// =====================================================================
//  BE スタジオ … 小さな窓（はじめる・書き出す・スキンメーカー・テクスチャ生成…）
//  制作: MaYo (mayo01297)  二次配布禁止
// =====================================================================
import { S, A, emit, changed, pushUndo, select, selCube, listProjects, loadProject, deleteProject, prefGet, prefSet } from "./state.js";
import { h, download, canvasToBytes, sanitizeId, hexToRgb, rgbToHex, jsonStr, r4 } from "./util.js";
import { modal, toast, confirmBox, chips, swatches, slider, check, select as selectF, colorInput, btn, numField } from "./ui.js";
import { TEMPLATES, validate, allCubes, faceRegions, regionRect, texSync, texClone, texResize, texScale, makeShape, SHAPES, newBone, newCube, uniqueBoneName, cubeCenter, fillCubeFlat, FACES, texFromSource, boneByName } from "./model.js";
import { SKIN_CHOICES, SKIN_COLORS, defaultSkinOpts, randomSkinOpts, generateSkin, makeSkinBones, FACE_STYLES, drawFace } from "./skin.js";
import { MATERIALS, matById, paintCube, fillRect, standalone, adjustHSL, replaceColor, autoColorByName, fillHoles, avgColor } from "./texgen.js";
import { boneRoles, makePreset, evalAnim, animTime } from "./anim.js";
import { geoJSON, animJSON, bbmodel, exportOBJ, exportGLTF, buildEntityAddon, buildBlockAddon, buildSkinPack, readAny, projectFromGeo, projectFromBB, animsFromJSON, BEHAVIORS, zip } from "./io.js";
import { Renderer } from "./render.js";

const KIND_JP = { skin: "スキン", entity: "モブ", block: "ブロック" };

// ---------------------------------------------------------------- 小さな 3D プレビュー
function miniViewer(canvas, p, o = {}) {
  let r;
  try { r = new Renderer(canvas, { transparent: true }); } catch (e) { return { stop() {}, set() {} }; }
  r.setProject(p); r.opt.grid = false; r.view("iso"); r.frame(); r.cam.dist *= 1.05;
  let run = true, t0 = performance.now(), anim = o.pose ? makePreset(p, o.pose) : null;
  if (anim && anim.error) anim = null;
  let drag = null;
  canvas.addEventListener("pointerdown", (e) => { drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener("pointermove", (e) => { if (!drag) return; r.orbit(e.clientX - drag[0], e.clientY - drag[1]); drag = [e.clientX, e.clientY]; });
  canvas.addEventListener("pointerup", () => (drag = null));
  const tick = (ts) => {
    if (!run) return;
    const t = (ts - t0) / 1000;
    if (!drag && o.spin !== false) r.cam.yaw += 0.004;
    r.pose = anim ? evalAnim(anim, animTime(anim, t), { life: t }) : null;
    r.draw(); requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return {
    stop() { run = false; const ext = r.gl.getExtension("WEBGL_lose_context"); ext && ext.loseContext(); },
    set(np) { p = np; r.setProject(np); if (o.pose) { anim = makePreset(np, o.pose); if (anim.error) anim = null; } },
    r,
  };
}

// ---------------------------------------------------------------- はじめる
export function startDialog(first) {
  const card = (icon, title, desc, fn, cls = "") => h("button", { type: "button", class: "tcard " + cls, onclick: fn }, h("span", { class: "tci" }, icon), h("b", null, title), h("small", null, desc));
  let m;
  const open = (p, mode) => { A.setProject(p, mode ? { mode } : {}); m.close(); };
  const mobs = Object.entries(TEMPLATES).filter(([, t]) => t.kind === "entity"), blocks = Object.entries(TEMPLATES).filter(([, t]) => t.kind === "block");
  const recent = listProjects();
  const body = h("div", { class: "start" },
    first ? h("div", { class: "hello" }, h("b", null, "ようこそ BE スタジオへ！"), h("span", null, "マイクラ統合版の スキン・モブ・ブロック を、インストールなしで作れます。作ったものは、このブラウザに自動で保存されます。")) : null,
    h("h3", null, "🧍 スキン（自分の見た目）"),
    h("div", { class: "tgrid" },
      card("🪄", "かんたんスキンメーカー", "髪型や服をえらぶだけ", () => { m.close(); skinMakerDialog(true); }, "hot"),
      card("🧑", "スティーブ型", "うでが 4 ドット", () => open(A.createProject("skin", null, { name: "マイスキン", slim: false }))),
      card("👩", "アレックス型", "うでが 3 ドット", () => open(A.createProject("skin", null, { name: "マイスキン", slim: true, skinOpts: { ...defaultSkinOpts(), slim: true, hair: "long" } }))),
      card("🖼", "画像から", "PNG のスキンを読みこむ", () => { m.close(); A.pickFile(".png"); })),
    h("h3", null, "🐷 モブ（動くキャラ）", h("small", null, "　アドオンにすると、スポーンエッグで出せます")),
    h("div", { class: "tgrid" }, mobs.map(([id, t]) => card(t.icon, t.name, t.desc, () => open(A.createProject("entity", id, { name: t.name.replace(/（.*）/, "") }), "model")))),
    S.p && S.p.kind === "skin" ? h("div", { class: "tgrid" }, card("✨", "いまのスキンからモブを作る", "このスキンのキャラが、ゲームの中で歩きまわる！", () => open(skinToMob(), "model"), "hot wide")) : null,
    h("h3", null, "🧱 ブロック（置けるもの）"),
    h("div", { class: "tgrid" }, blocks.map(([id, t]) => card(t.icon, t.name, t.desc, () => open(A.createProject("block", id, { name: t.name.replace(/（.*）/, "") }), "model")))),
    h("h3", null, "📂 ファイルをひらく"),
    h("div", { class: "tgrid" }, card("📂", "ファイルをえらぶ", ".png / .geo.json / .bbmodel / .mcpack / .mcaddon / .animation.json", () => { m.close(); A.pickFile(); }, "wide")),
    h("p", { class: "sub" }, "ファイルは、この画面にドラッグ＆ドロップしても読みこめます。"),
    recent.length ? [h("h3", null, "🕘 最近の作品"), h("div", { class: "recent" }, recent.map((r) => h("div", { class: "ritem" + (S.p && S.p.pid === r.pid ? " cur" : "") },
      h("button", { type: "button", class: "rmain", onclick: async () => { const p = await loadProject(r.pid); if (p) open(p); else toast("読みこめませんでした", "warn"); } },
        r.thumb ? h("img", { src: r.thumb, alt: "", width: 56, height: 56 }) : h("span", { class: "rth" }, r.kind === "skin" ? "🧍" : r.kind === "block" ? "🧱" : "🐷"),
        h("span", { class: "rt" }, h("b", null, r.name), h("small", null, `${KIND_JP[r.kind] || ""}・${new Date(r.updated).toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}`))),
      h("button", { type: "button", class: "rdel", "aria-label": "消す", title: "消す", onclick: async (e) => { if (!(await confirmBox(`「${r.name}」を消しますか？（元に戻せません）`, "消す", true))) return; deleteProject(r.pid); e.target.closest(".ritem").remove(); } }, "🗑"))))] : null,
  );
  m = modal({ title: first ? "何をつくる？" : "プロジェクト", body, buttons: [], wide: true, cls: "startdlg" });
}
// スキンで「モデル」、ブロックで「アニメ」を押したとき … 新しくモブ・ブロックを作る
export function modelChooser(target) {
  const anim = target === "anim";
  let m;
  const go = (p) => { m.close(); A.setProject(p, { mode: anim ? "anim" : "model" }); toast(anim ? "アニメのモードにしました。左の「ワンクリックで作る」から始められます" : "モデルのモードにしました。パーツをクリックすると、矢印で動かせます", "ok", 4000); };
  const card = (icon, title, desc, fn, cls = "") => h("button", { type: "button", class: "tcard " + cls, onclick: fn }, h("span", { class: "tci" }, icon), h("b", null, title), h("small", null, desc));
  const name = (t) => t.name.replace(/（.*）/, "");
  const mobs = Object.entries(TEMPLATES).filter(([, t]) => t.kind === "entity"), blocks = Object.entries(TEMPLATES).filter(([, t]) => t.kind === "block");
  m = modal({
    title: anim ? "🎬 アニメを作る" : "🧊 モデル（形）を作る", wide: true, cls: "startdlg", buttons: [{ label: "やめる" }],
    body: h("div", { class: "start" },
      h("div", { class: "hello" }, h("b", null, anim ? "ブロックは動かないので、アニメはありません。" : "スキンは形が決まっているので、形を作るときは「モブ」か「ブロック」を新しく作ります。"),
        h("span", null, `いまの「${S.p.name}」は自動で保存されています（「📁 プロジェクト」→「最近の作品」でもどれます）。`)),
      S.p.kind === "skin" ? h("div", { class: "tgrid" }, card("✨", "いまのスキンからモブを作る", "このスキンのキャラの形を、そのまま編集できます", () => go(skinToMob()), "hot wide")) : null,
      h("h3", null, "🐷 モブ（動くキャラ）"),
      h("div", { class: "tgrid" }, mobs.map(([id, t]) => card(t.icon, t.name, t.desc, () => go(A.createProject("entity", id, { name: name(t) }))))),
      anim ? null : [h("h3", null, "🧱 ブロック（置けるもの）"), h("div", { class: "tgrid" }, blocks.map(([id, t]) => card(t.icon, t.name, t.desc, () => go(A.createProject("block", id, { name: name(t) })))))],
    ),
  });
}
function skinToMob() {
  const src = S.p, p = A.createProject("entity", "humanoid", { name: (src.name || "マイスキン") + "のモブ", image: src.tex.canvas });
  if (src.slim) for (const n of ["rightArm", "leftArm"]) { const b = boneByName(p, n); if (b) { const c = b.cubes[0]; c.size[0] = 3; if (n === "rightArm") c.origin[0] = -7; b.pivot[1] = 21.5; } }
  p.autoUV = false;
  return p;
}

// ---------------------------------------------------------------- かんたんスキンメーカー
export function skinMakerDialog(asNew) {
  let o = prefGet("skinOpts", null) || defaultSkinOpts();
  if (S.p && S.p.kind === "skin" && !asNew) o.slim = !!S.p.slim;
  const cv = h("canvas", { class: "mkview" });
  const preview = { kind: "skin", bones: makeSkinBones(o.slim), tex: generateSkin(o), geomW: 64, geomH: 64, slim: o.slim, anims: [] };
  let viewer = null;
  const update = () => { preview.slim = o.slim; preview.bones = makeSkinBones(o.slim); preview.tex = generateSkin(o); viewer && viewer.set(preview); };
  const part = (label, key, list) => h("div", { class: "mkrow" }, h("div", { class: "lab" }, label), chips(list, o[key], (v) => { o[key] = v; update(); }));
  const col = (label, key, list) => h("div", { class: "mkrow" }, h("div", { class: "lab" }, label), h("div", { class: "mkcol" }, swatches(list, o[key], (c) => { o[key] = c; update(); }), colorInput(o[key], (c) => { o[key] = c; update(); })));
  const form = h("div", { class: "mkform" });
  const fill = () => {
    form.innerHTML = "";
    form.append(
      h("div", { class: "mkrow" }, h("div", { class: "lab" }, "体型"), chips([[false, "スティーブ（太いうで）"], [true, "アレックス（細いうで）"]], o.slim, (v) => { o.slim = v; update(); })),
      col("はだの色", "skin", SKIN_COLORS.skin), part("髪型", "hair", SKIN_CHOICES.hair), col("髪の色", "hairColor", SKIN_COLORS.hair),
      part("目", "eyes", SKIN_CHOICES.eyes), col("目の色", "eyeColor", SKIN_COLORS.eye), part("口", "mouth", SKIN_CHOICES.mouth),
      h("div", { class: "mkrow" }, check("ほっぺを赤く", o.blush, (v) => { o.blush = v; update(); })),
      part("上の服", "top", SKIN_CHOICES.top), col("服の色", "topColor", SKIN_COLORS.cloth), col("服の 2 つめの色（ひも・中のシャツ・ネクタイ）", "topColor2", SKIN_COLORS.cloth),
      part("下の服", "bottom", SKIN_CHOICES.bottom), col("ズボン・スカートの色", "bottomColor", SKIN_COLORS.cloth),
      part("くつ", "shoes", SKIN_CHOICES.shoes), col("くつの色", "shoesColor", SKIN_COLORS.cloth),
      part("アクセサリー", "acc", SKIN_CHOICES.acc), col("アクセサリーの色", "accColor", SKIN_COLORS.cloth),
      h("div", { class: "mkrow" }, check("陰影をつける（立体的に）", o.shading, (v) => { o.shading = v; update(); }), check("ざらざら（マイクラっぽく）", o.noise, (v) => { o.noise = v; update(); })),
    );
  };
  fill();
  const body = h("div", { class: "maker" }, h("div", { class: "mkleft" }, cv, h("div", { class: "ibtns center" }, btn("🎲 おまかせ", () => { o = randomSkinOpts(); fill(); update(); }, { cls: "accent", hint: "ランダムに組み合わせます。何度でも押せます" }), btn("↺ 最初から", () => { o = defaultSkinOpts(); fill(); update(); })), h("p", { class: "sub center" }, "ドラッグで回せます。できたら、ペイントで細かく手直しもできます。")), form);
  const m = modal({
    title: "🪄 かんたんスキンメーカー", body, wide: true, cls: "makerdlg",
    buttons: [{ label: "やめる" }, { label: S.p && S.p.kind === "skin" && !asNew ? "いまのスキンを置きかえる" : "このスキンで始める", primary: true, onClick: () => {
      prefSet("skinOpts", o);
      if (S.p && S.p.kind === "skin" && !asNew) {
        pushUndo(); S.p.slim = o.slim; S.p.bones = makeSkinBones(o.slim); S.p.tex = generateSkin(o); S.p.geomW = S.p.geomH = 64;
        A.R && (A.R.markDirty(), (A.R.texRef = null)); A.TV.fitted = false; changed("model", "texture"); A.applyVisibility(); A.redraw();
      } else A.setProject(A.createProject("skin", null, { name: "マイスキン", slim: o.slim, skinOpts: o }));
      toast("スキンができました！ ペイントで手直ししたり、「書き出す」でゲームに入れられます", "ok", 4000);
    } }],
    onClose: () => viewer && viewer.stop(),
  });
  requestAnimationFrame(() => { viewer = miniViewer(cv, preview, { pose: "walk" }); });
}

// ---------------------------------------------------------------- テクスチャ生成
export function texgenDialog() {
  const sel = selCube();
  let mat = prefGet("texMat", "stone"), color = matById(mat).color, seed = 7, depth = true, outline = false;
  const big = h("canvas", { class: "tgprev", width: 192, height: 192 });
  const draw = () => {
    const t = standalone(mat, 16, { color, seed }), x = big.getContext("2d");
    x.imageSmoothingEnabled = false;
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) x.drawImage(t.canvas, i * 64, j * 64, 64, 64);
  };
  const ci = colorInput(color, (c) => { color = c; draw(); });
  const grid = h("div", { class: "matgrid" }, MATERIALS.map((m) => {
    const t = standalone(m.id, 16, { color: m.color, seed: 3 });
    const b = h("button", { type: "button", class: "mat" + (m.id === mat ? " on" : ""), onclick: () => { grid.querySelectorAll(".on").forEach((x) => x.classList.remove("on")); b.classList.add("on"); mat = m.id; color = m.color; ci.value = color; draw(); prefSet("texMat", mat); } },
      h("img", { src: t.canvas.toDataURL(), alt: "", width: 40, height: 40 }), h("span", null, m.name));
    return b;
  }));
  const apply = (target) => {
    pushUndo();
    const opts = { color, seed, depth, outline, tile: true };
    if (target === "sel" && sel) paintCube(S.p, sel.cube, mat, opts);
    else if (target === "all") for (const { cube } of allCubes(S.p)) paintCube(S.p, cube, mat, opts);
    else fillRect(S.p.tex, { x: 0, y: 0, w: S.p.tex.w, h: S.p.tex.h }, mat, { ...opts, k: texScale(S.p), tile: true, depth: false });
    texSync(S.p.tex); emit("texture"); emit("dirty");
    toast("ぬりました！（元に戻す: Ctrl+Z）", "ok");
  };
  draw();
  modal({
    title: "🧱 テクスチャ生成", wide: true,
    body: h("div", { class: "texgen" },
      h("div", { class: "tgl" }, big, h("div", { class: "row" }, h("span", { class: "lab" }, "色"), ci, btn("🎲 もよう", () => { seed = Math.floor(Math.random() * 1e6); draw(); }, { hint: "同じ素材で、ちがうもようを作ります" })),
        check("立体感（上を明るく・下を暗く）", depth, (v) => (depth = v)), check("ふちどり", outline, (v) => (outline = v)),
        h("p", { class: "sub" }, "3×3 にならべて、つなぎ目が自然か見られます。")),
      h("div", { class: "tgr" }, grid)),
    buttons: [
      { label: "🖼 PNG で保存（16×16）", onClick: async () => { const t = standalone(mat, 16, { color, seed }); download(new Blob([await canvasToBytes(t.canvas)], { type: "image/png" }), `${mat}.png`); return false; } },
      { label: "テクスチャ全体に", onClick: () => apply("whole") },
      { label: "全部のパーツに", onClick: () => apply("all") },
      sel ? { label: `「${sel.cube.name || sel.bone.name}」にぬる`, primary: true, onClick: () => apply("sel") } : { label: "（パーツをえらぶと 1 つだけにぬれます）", onClick: () => false },
    ],
  });
}

// ---------------------------------------------------------------- 顔をかく
export function faceDialog() {
  let target = selCube();
  if (!target) { const R = boneRoles(S.p); if (R.head && R.head.cubes[0]) target = { bone: R.head, cube: R.head.cubes[0] }; }
  if (!target) { toast("顔をかくパーツ（頭）をえらんでください（ペイントの「えらぶ」ツール）", "warn", 3800); return; }
  let style = "normal", eye = "#2a2a2a";
  modal({
    title: "🙂 顔をかく",
    body: h("div", null, h("p", { class: "sub" }, `「${target.cube.name || target.bone.name}」の前の面にかきます。`), h("div", { class: "lab" }, "顔のタイプ"), chips(FACE_STYLES, style, (v) => (style = v)),
      h("div", { class: "lab" }, "目の色"), swatches(["#2a2a2a", "#3b6fd1", "#3aa35a", "#c0392b", "#8e44ad", "#e67e22", "#ffffff"], eye, (c) => (eye = c))),
    buttons: [{ label: "やめる" }, { label: "かく", primary: true, onClick: () => { pushUndo(); drawFace(S.p, faceRegions(target.cube).north, style, eye); texSync(S.p.tex); emit("texture"); emit("dirty"); toast("顔をかきました", "ok"); } }],
  });
}

// ---------------------------------------------------------------- 形を追加
export function shapesDialog() {
  let shape = "cylinder", d = 8, hh = 8, n = 4;
  const body = h("div", null,
    h("div", { class: "shapes" }, SHAPES.map((s) => { const b = h("button", { type: "button", class: "shape" + (s.id === shape ? " on" : ""), onclick: () => { body.querySelectorAll(".shape.on").forEach((x) => x.classList.remove("on")); b.classList.add("on"); shape = s.id; } }, h("span", { class: "si" }, s.icon), h("span", null, s.name)); return b; })),
    h("div", { class: "row" }, numField({ label: "直径・幅", value: d, step: 1, min: 1, max: 48, onInput: (v) => (d = v) }), numField({ label: "高さ", value: hh, step: 1, min: 1, max: 48, onInput: (v) => (hh = v) }), numField({ label: "なめらかさ・段", value: n, step: 1, min: 2, max: 8, onInput: (v) => (n = v) })),
    h("p", { class: "sub" }, "立方体を組み合わせて作ります。えらんでいるパーツの上（または中心）に置きます。"));
  modal({
    title: "🔷 形を追加", body,
    buttons: [{ label: "やめる" }, { label: "追加", primary: true, onClick: () => {
      const f = selCube(), sb = S.sel.bone && S.p.bones.find((b) => b.id === S.sel.bone);
      const base = f ? [cubeCenter(f.cube)[0], f.cube.origin[1] + f.cube.size[1], cubeCenter(f.cube)[2]] : sb ? [...sb.pivot] : [0, 0, 0];
      const cubes = makeShape(shape, { d, h: hh, n });
      let b;
      A.modelChange(() => {
        b = newBone({ name: uniqueBoneName(S.p, shape), pivot: base.map(r4) });
        b.parent = f ? f.bone.id : sb ? sb.id : null;
        b.cubes = cubes.map((c) => newCube({ ...c, origin: [r4(c.origin[0] + base[0]), r4(c.origin[1] + base[1]), r4(c.origin[2] + base[2])], pivot: c.pivot ? [r4(c.pivot[0] + base[0]), r4(c.pivot[1] + base[1]), r4(c.pivot[2] + base[2])] : null }));
        S.p.bones.push(b);
      }, { panels: true });
      select(b, null);
      toast(`${SHAPES.find((s) => s.id === shape).name}を追加しました（立方体 ${cubes.length} 個）`, "ok");
    } }],
  });
}

// ---------------------------------------------------------------- 色をかえる・置きかえる・HD・おまかせ着色
function selRects() {
  const f = selCube(); if (!f) return null;
  const k = texScale(S.p), R = faceRegions(f.cube);
  return FACES.map((x) => R[x]).filter(Boolean).map((r) => regionRect(r, k));
}
export function adjustDialog() {
  pushUndo();
  const src = new Uint8ClampedArray(S.p.tex.img.data), rects = selRects();
  let dh = 0, ds = 0, dl = 0, done = false;
  const run = () => {
    S.p.tex.img.data.set(src);
    if (rects) rects.forEach((q) => adjustHSL(S.p.tex, src, q, dh, ds, dl)); else adjustHSL(S.p.tex, src, null, dh, ds, dl);
    texSync(S.p.tex); emit("texture");
  };
  modal({
    title: "🎚 色をかえる",
    body: h("div", null, h("p", { class: "sub" }, rects ? "えらんでいるパーツだけ変えます。" : "テクスチャ全体を変えます（パーツをえらぶと、そこだけ変えられます）。"),
      slider({ label: "色合い", value: 0, min: -180, max: 180, step: 1, unit: "°", onInput: (v) => { dh = v; run(); } }),
      slider({ label: "あざやかさ", value: 0, min: -1, max: 1, step: 0.02, onInput: (v) => { ds = v; run(); } }),
      slider({ label: "明るさ", value: 0, min: -0.8, max: 0.8, step: 0.02, onInput: (v) => { dl = v; run(); } })),
    buttons: [{ label: "やめる", onClick: () => { S.p.tex.img.data.set(src); texSync(S.p.tex); emit("texture"); } }, { label: "決定", primary: true, onClick: () => { done = true; emit("dirty"); } }],
    onClose: (v) => { if (!done && v == null) { S.p.tex.img.data.set(src); texSync(S.p.tex); emit("texture"); } },
  });
}
export function replaceDialog() {
  let from = rgbToHex(S.painter.color2), to = rgbToHex(S.painter.color), tol = 24;
  modal({
    title: "🔁 色を置きかえ",
    body: h("div", null, h("p", { class: "sub" }, "「この色」に近い色を、まとめて「新しい色」にします（明るさのちがいは残します）。スポイトで色をひろってから使うと便利です。"),
      h("div", { class: "row" }, h("span", { class: "lab" }, "この色"), colorInput(from, (c) => (from = c)), h("span", { class: "lab" }, "→ 新しい色"), colorInput(to, (c) => (to = c))),
      slider({ label: "近さ", value: tol, min: 0, max: 120, step: 1, onInput: (v) => (tol = v), hint: "大きいほど、にた色もまとめて置きかえます" })),
    buttons: [{ label: "やめる" }, { label: "置きかえる", primary: true, onClick: () => { pushUndo(); const rects = selRects(); let n = 0; if (rects) rects.forEach((q) => (n += replaceColor(S.p.tex, hexToRgb(from), hexToRgb(to), tol, q))); else n = replaceColor(S.p.tex, hexToRgb(from), hexToRgb(to), tol); emit("texture"); emit("dirty"); toast(`${n} ドット置きかえました`); } }],
  });
}
export function hdDialog() {
  const k = texScale(S.p), t = S.p.tex;
  modal({
    title: "🔍 細かくする（HD）",
    body: h("div", null, h("p", null, `いまの細かさ：${k} 倍（${t.w}×${t.h}）`), h("p", { class: "sub" }, "2 倍にすると、同じ形のまま、1 ドットを 4 つに分けてもっと細かくかけます。スキンは 128×128 の HD スキンになります。")),
    buttons: [
      { label: "やめる" },
      k > 1 ? { label: "元の細かさにもどす", onClick: () => { pushUndo(); S.p.tex = texResize(t, t.w / 2, t.h / 2, "scale"); A.TV.fitted = false; changed("texture"); A.R && (A.R.texRef = null); } } : null,
      t.w * 2 <= 1024 ? { label: "2 倍にする", primary: true, onClick: () => { pushUndo(); S.p.tex = texResize(t, t.w * 2, t.h * 2, "scale"); A.TV.fitted = false; changed("texture"); A.R && (A.R.texRef = null); toast("2 倍の細かさにしました", "ok"); } } : null,
    ].filter(Boolean),
  });
}
export function autoColorDialog() {
  modal({
    title: "🎨 名前でおまかせ着色",
    body: h("div", null, h("p", null, "パーツやボーンの名前に、次の言葉が入っていると、自動で質感をぬります。"), h("p", { class: "sub" }, "eye/目 → 白・nose/beak → オレンジ・leaf/葉 → 葉っぱ・wood/table/木 → 木の板・stone/石 → 石・metal/iron/sword → 金属・gold/crown → 金・gem/crystal → 宝石・glass → ガラス・lamp/light/fire → 光る・hair/fur/tail → 毛皮・scale → うろこ・cloth/cape → 布・boot/shoe → 革")),
    buttons: [{ label: "やめる" }, { label: "ぬる", primary: true, onClick: () => { pushUndo(); const n = autoColorByName(S.p, { seed: Math.floor(Math.random() * 1000) }); emit("texture"); emit("dirty"); toast(n ? `${n} 個のパーツをぬりました` : "合う名前のパーツがありませんでした", n ? "ok" : "warn"); } }],
  });
}

// ---------------------------------------------------------------- チェック
export function checkDialog() {
  const box = h("div", { class: "checks" });
  const fill = () => {
    box.innerHTML = "";
    for (const it of validate(S.p)) {
      box.appendChild(h("div", { class: "ck " + it.lv }, h("span", { class: "cki" }, { error: "⛔", warn: "⚠️", info: "ℹ️", ok: "✅" }[it.lv]), h("span", { class: "ckm" }, it.msg),
        it.fix ? btn(it.fixLabel || "直す", () => { fixIssue(it.fix); fill(); }, { cls: "accent sm" }) : null));
    }
  };
  fill();
  modal({ title: "✅ チェック", body: h("div", null, h("p", { class: "sub" }, "ゲームに入れる前に、よくある失敗を調べます。"), box) });
}
export function fixIssue(fix) {
  const p = S.p;
  if (fix === "renameDup" || fix === "renameAscii") {
    A.modelChange(() => {
      const used = new Set();
      for (const b of p.bones) {
        let n = fix === "renameAscii" && !/^[A-Za-z0-9_.\-]+$/.test(b.name) ? sanitizeId(b.name, "bone") : b.name;
        if (used.has(n)) { let i = 2; while (used.has(n + i)) i++; n = n + i; }
        b.name = n; used.add(n);
      }
    }, { noUV: true, panels: true });
  } else if (fix === "repack") { const was = p.autoUV; p.autoUV = true; A.modelChange(() => {}); p.autoUV = was; }
  else if (fix === "fillEmpty") {
    pushUndo();
    const k = texScale(p);
    for (const { cube } of allCubes(p)) {
      const R = faceRegions(cube); let solid = false;
      for (const f of FACES) { const r = R[f]; if (!r) continue; const q = regionRect(r, k); for (let y = q.y; y < q.y + q.h && !solid; y++) for (let x = q.x; x < q.x + q.w; x++) { const i = (y * p.tex.w + x) * 4; if (p.tex.img.data[i + 3]) { solid = true; break; } } }
      if (!solid) fillCubeFlat(p, cube, [150, 150, 160]);
    }
    texSync(p.tex); changed("texture");
  } else if (fix === "fillHoles") {
    pushUndo();
    const k = texScale(p), rects = [];
    for (const { cube } of allCubes(p)) if (!cube.overlay) { const R = faceRegions(cube); for (const f of FACES) rects.push(regionRect(R[f], k)); }
    fillHoles(p, rects); changed("texture");
  }
  toast("直しました", "ok");
}

// ---------------------------------------------------------------- 書き出す
export function exportDialog() {
  const p = S.p, issues = validate(p), errs = issues.filter((x) => x.lv === "error").length, warns = issues.filter((x) => x.lv === "warn").length;
  const meta = { name: p.name, author: prefGet("author", ""), desc: "" };
  const icon = async () => { const c = A.snapshot(256); return c ? canvasToBytes(c) : null; };
  const save = async (blob, name, guide) => { download(blob, name); emit("dirty"); if (guide) installGuide(guide, name); else toast(`「${name}」をダウンロードしました`, "ok"); };
  const png = async () => new Blob([await canvasToBytes(p.tex.canvas)], { type: "image/png" });
  const json = (o) => new Blob([jsonStr(o)], { type: "application/json" });
  let geoFmt = "1.12.0";
  const card = (title, desc, fn, o = {}) => {
    const b = h("button", { type: "button", class: "primary", onclick: async () => { b.disabled = true; b.textContent = "作成中…"; try { await fn(); } catch (e) { console.error(e); toast("書き出せませんでした: " + e.message, "warn", 5000); } b.disabled = false; b.textContent = "ダウンロード"; } }, "ダウンロード");
    return h("div", { class: "ecard" + (o.rec ? " rec" : "") }, h("div", { class: "et" }, o.rec ? h("span", { class: "recb" }, "おすすめ") : null, h("b", null, title), h("small", null, desc)), o.extra || null, h("div", { class: "eb" }, b));
  };
  const s = p.settings, id = p.ident;
  const cards = [];
  if (p.kind === "skin") {
    const others = listProjects().filter((x) => x.kind === "skin" && x.pid !== p.pid);
    const pick = new Set();
    const list = others.length ? h("div", { class: "packlist" }, h("div", { class: "lab" }, "いっしょに入れるスキン（このブラウザに保存されているもの）"), others.map((o) => check(o.name, false, (v) => (v ? pick.add(o.pid) : pick.delete(o.pid))))) : null;
    cards.push(card("スキンの画像（PNG）", "マイクラの「着せかえ」→「クラシックスキン」→「新しいスキンを読みこむ」で使えます。", async () => save(await png(), `${id}.png`, "skinpng"), { rec: true }));
    cards.push(card("スキンパック（.mcpack）", "ダブルタップ・ダブルクリックでマイクラに入れられる、スキンのセット。", async () => {
      const skins = [{ name: p.name, png: await canvasToBytes(p.tex.canvas), slim: p.slim }];
      for (const pid of pick) { const q = await loadProject(pid); if (q) skins.push({ name: q.name, png: await canvasToBytes(q.tex.canvas), slim: q.slim }); }
      const { blob } = buildSkinPack(p, { name: meta.name, skins, icon: await icon() });
      save(blob, `${sanitizeId(meta.name, id)}.mcpack`, "skinpack");
    }, { extra: list }));
  }
  if (p.kind === "entity") {
    const behaviors = selectF("動き方", BEHAVIORS, s.behavior, (v) => (s.behavior = v));
    const avg = avgColor(p.tex), egg1 = rgbToHex(avg), egg2 = rgbToHex(avg.map((v) => (v > 128 ? v * 0.45 : Math.min(255, v * 1.8 + 40))));
    let e1 = s.egg1 || egg1, e2 = s.egg2 || egg2;
    const extra = h("div", { class: "eset" }, behaviors,
      h("div", { class: "row" }, numField({ label: "体力", value: s.health, step: 1, min: 1, max: 1000, onInput: (v) => (s.health = v) }), numField({ label: "速さ", value: s.speed, step: 0.05, min: 0, max: 2, onInput: (v) => (s.speed = v) })),
      h("div", { class: "row" }, numField({ label: "攻撃力", value: s.damage, step: 1, min: 0, max: 100, onInput: (v) => (s.damage = v), hint: "「敵」のときだけ使います" }), numField({ label: "大きさ", value: s.scale, step: 0.1, min: 0.1, max: 10, onInput: (v) => (s.scale = v) })),
      h("div", { class: "row" }, check("火・溶岩でダメージを受けない", s.fireproof, (v) => (s.fireproof = v)), check("こわれない（置物のとき）", s.invincible, (v) => (s.invincible = v))),
      h("div", { class: "row" }, h("span", { class: "lab" }, "スポーンエッグの色"), colorInput(e1, (c) => (e1 = s.egg1 = c)), colorInput(e2, (c) => (e2 = s.egg2 = c))),
      h("p", { class: "sub" }, `アニメ ${p.anims.length} 個（ゲームで動くタイミングは「アニメ」で設定）・当たり判定はモデルの大きさから自動で決めます。`));
    cards.push(card("アドオン（.mcaddon）", "そのままゲームで使えるセット。スポーンエッグ（クリエイティブの持ち物）で出せます。", async () => { const r = await buildEntityAddon(p, { ...meta, egg1: e1, egg2: e2, icon: await icon(), fmt: geoFmt }); save(r.blob, `${sanitizeId(meta.name, id)}_v${r.ver.join("_")}.mcaddon`, "addon"); }, { rec: true, extra }));
    cards.push(card("リソースパックだけ（.mcpack）", "見た目だけのパック。ほかの人のアドオンに使うときに。", async () => { const r = await buildEntityAddon(p, { ...meta, egg1: e1, egg2: e2, icon: await icon(), bp: false }); save(r.blob, `${sanitizeId(meta.name, id)}_RP.mcpack`, "pack"); }));
    cards.push(card("アニメ（.animation.json）", "統合版のアニメのファイル。イージングは自動で変換します。", async () => save(json(animJSON(p)), `${id}.animation.json`)));
  }
  if (p.kind === "block") {
    const extra = h("div", { class: "eset" },
      h("div", { class: "row" }, numField({ label: "かたさ（秒）", value: s.hardness, step: 0.5, min: 0, max: 60, onInput: (v) => (s.hardness = v), hint: "こわすのにかかる時間" }), numField({ label: "光る強さ", value: s.light, step: 1, min: 0, max: 15, onInput: (v) => (s.light = v), hint: "0〜15（たいまつは 14）" })),
      selectF("音", [["stone", "石"], ["wood", "木"], ["grass", "草"], ["gravel", "砂利"], ["sand", "砂"], ["glass", "ガラス"], ["metal", "金属"], ["cloth", "布"], ["lantern", "ランタン"], ["amethyst_block", "アメジスト"]], s.sound, (v) => (s.sound = v)),
      check("通りぬけられる（当たり判定なし）", s.noCollision, (v) => (s.noCollision = v)),
      check("バイブラントビジュアル / RTX 用のテクスチャも作る（PBR）", s.pbr, (v) => (s.pbr = v), "金属っぽさ・光る部分・でこぼこの画像を自動で作って入れます"),
      h("div", { class: "row" }, slider({ label: "金属っぽさ", value: s.metal || 0, min: 0, max: 1, step: 0.05, onInput: (v) => (s.metal = v) }), slider({ label: "ザラザラ", value: s.rough ?? 0.8, min: 0, max: 1, step: 0.05, onInput: (v) => (s.rough = v) })));
    cards.push(card("アドオン（.mcaddon）", "そのまま置けるブロック。クリエイティブの「建築」タブに出ます。", async () => { const r = await buildBlockAddon(p, { ...meta, icon: await icon(), noCollision: s.noCollision }); save(r.blob, `${sanitizeId(meta.name, id)}_v${r.ver.join("_")}.mcaddon`, "addon"); }, { rec: true, extra }));
  }
  const fmtSel = selectF("形式", [["1.12.0", "1.12.0（いちばん使える）"], ["1.16.0", "1.16.0"], ["1.21.0", "1.21.0（新しい）"]], geoFmt, (v) => (geoFmt = v));
  cards.push(card("3D モデル（.geo.json）", "統合版のモデルのファイル。アドオン作りに。", async () => save(json(geoJSON(p, geoFmt)), `${id}.geo.json`), { extra: h("div", { class: "eset" }, fmtSel) }));
  if (p.kind !== "skin") cards.push(card("テクスチャ（PNG）", "モデルの絵だけ。", async () => save(await png(), `${id}.png`)));
  cards.push(card("Blockbench（.bbmodel）", "Blockbench でひらいて、続きを作れます（アニメもいっしょ）。", async () => save(json(bbmodel(p)), `${id}.bbmodel`)));
  cards.push(card("glTF（.gltf）", "Blender・Unity・Web などで使える 3D 形式（アニメつき）。", async () => save(await exportGLTF(p), `${id}.gltf`)));
  cards.push(card("OBJ（.obj + .mtl + .png）", "いろいろな 3D ソフト・3D プリント用（ZIP）。", async () => save(await exportOBJ(p), `${id}_obj.zip`)));
  if (p.kind !== "skin") cards.push(card("ぜんぶまとめて（ZIP）", "geo.json・animation.json・PNG・bbmodel をまとめて。", async () => save(zip([
    { name: `${id}.geo.json`, data: jsonStr(geoJSON(p, geoFmt)) }, ...(p.anims.length ? [{ name: `${id}.animation.json`, data: jsonStr(animJSON(p)) }] : []),
    { name: `${id}.png`, data: await canvasToBytes(p.tex.canvas) }, { name: `${id}.bbmodel`, data: jsonStr(bbmodel(p)) }]), `${id}_files.zip`)));

  const body = h("div", { class: "export" },
    h("div", { class: "emeta" },
      h("label", { class: "selw" }, h("span", null, "表示名"), h("input", { type: "text", class: "field sm", value: meta.name, oninput: (e) => (meta.name = e.target.value || p.name), "data-hint": "ゲームの中で表示される名前" })),
      h("label", { class: "selw" }, h("span", null, "作った人"), h("input", { type: "text", class: "field sm", value: meta.author, placeholder: "なくても OK", oninput: (e) => { meta.author = e.target.value; prefSet("author", meta.author); } })),
      h("div", { class: "eid" }, `ID：${p.ns}:${p.ident}`)),
    errs || warns ? h("div", { class: "ewarn " + (errs ? "error" : "warn") }, `${errs ? `⛔ 問題 ${errs} 個` : ""}${errs && warns ? "・" : ""}${warns ? `⚠️ 注意 ${warns} 個` : ""}　`, btn("チェックを見る", () => checkDialog(), { cls: "sm" })) : h("div", { class: "eok" }, "✅ チェック OK"),
    h("div", { class: "ecards" }, cards));
  modal({ title: "⬇ 書き出す", body, wide: true, buttons: [] });
}
function installGuide(kind, name) {
  const steps = {
    addon: ["ダウンロードした「" + name + "」をひらく（Windows はダブルクリック・スマホは「Minecraft でひらく」）", "マイクラが起動して「インポート成功」と出たら OK", "ワールドの設定 → 「ビヘイビアパック」と「リソースパック」で、このパックを「有効」にする", "クリエイティブの持ち物の「スポーンエッグ」（ブロックは「建築」）から出せます"],
    pack: ["ダウンロードしたファイルをひらく（マイクラでインポート）", "ワールドの設定 → 「リソースパック」で有効にする"],
    skinpack: ["ダウンロードした .mcpack をひらく（マイクラでインポート）", "「着せかえ（ドレッシングルーム）」→ クラシックスキンの一覧にスキンパックが出ます"],
    skinpng: ["マイクラの「着せかえ（ドレッシングルーム）」をひらく", "「クラシックスキン」→「所有済み」の「インポート」→「新しいスキンを選択」", `ダウンロードした「${name}」をえらび、${S.p && S.p.slim ? "細いうで（アレックス）" : "太いうで（スティーブ）"} をえらぶ`],
  }[kind];
  modal({
    title: "🎮 ゲームに入れる方法",
    body: h("div", null, h("p", { class: "sub" }, `「${name}」をダウンロードしました。`), h("ol", { class: "guide" }, steps.map((s) => h("li", null, s))),
      kind === "addon" ? h("p", { class: "sub" }, "※ もう一度書き出すと、バージョンが自動で上がります。マイクラに入れなおすと新しい版に置きかわります。") : null),
  });
}

// ---------------------------------------------------------------- ファイルを読みこむ
export async function openFile(file) {
  let res;
  try { res = await readAny(file); } catch (e) { toast(e.message || "読みこめませんでした", "warn", 5000); return; }
  if (res.type === "image") return openImage(res.image, res.name);
  if (res.type === "bbmodel") { const p = await projectFromBB(res.json); A.setProject(p); toast("Blockbench のモデルをひらきました", "ok"); return; }
  if (res.type === "anim") {
    if (!S.p || S.p.kind === "skin" || S.p.kind === "block") { toast("アニメはモブのプロジェクトに読みこめます", "warn"); return; }
    const list = animsFromJSON(res.json, S.p);
    if (!list.length) { toast("このモデルのボーンに合うアニメがありませんでした", "warn"); return; }
    pushUndo(); S.p.anims.push(...list); S.anim.id = list[0].id; emit("anim"); A.setMode("anim", true);
    toast(`アニメを ${list.length} 個読みこみました`, "ok"); return;
  }
  if (res.type === "geo") return chooseGeo(res.geos, null, []);
  if (res.type === "pack") return chooseGeo(res.geos, null, res.anims);
  if (res.type === "skinpack" || res.type === "images") {
    const items = res.type === "skinpack" ? res.skins : res.images;
    if (!items.length) { toast("画像が見つかりませんでした", "warn"); return; }
    const m = modal({ title: res.type === "skinpack" ? "スキンをえらぶ" : "画像をえらぶ", wide: true, buttons: [{ label: "やめる" }],
      body: h("div", { class: "pickgrid" }, items.map((s) => h("button", { type: "button", class: "pick", onclick: () => { m.close(); res.type === "skinpack" ? A.setProject(A.createProject("skin", null, { name: s.name, image: s.image, slim: s.slim })) : openImage(s.image, s.name); } }, h("img", { src: s.image.src, alt: "", class: "pixel" }), h("span", null, s.name)))) });
  }
}
function chooseGeo(geos, _, anims) {
  const open = async (g, kind) => {
    const p = projectFromGeo(g, kind);
    if (g.texture) { p.tex = texFromSource(g.texture); }
    else { const { templateTexture } = await import("./texgen.js"); templateTexture(p, {}); toast("テクスチャがなかったので、仮の色をぬりました。PNG をドロップするとテクスチャになります", "info", 5000); }
    for (const a of anims || []) p.anims.push(...animsFromJSON(a, p));
    A.setProject(p);
  };
  let kind = "entity";
  const m = modal({ title: "モデルをえらぶ", buttons: [{ label: "やめる" }],
    body: h("div", null, h("div", { class: "lab" }, "どれとしてひらく？"), chips([["entity", "モブ"], ["block", "ブロック"]], kind, (v) => (kind = v)),
      h("div", { class: "pickgrid list" }, geos.map((g) => h("button", { type: "button", class: "pick", onclick: () => { m.close(); open(g, kind); } }, h("b", null, g.id), h("small", null, `ボーン ${g.bones.length}・${g.tw || "?"}×${g.th || "?"}${g.texture ? "・テクスチャあり" : ""}`))))) });
}
function openImage(img, name) {
  const w = img.width, hh = img.height, skinLike = (w === 64 && (hh === 64 || hh === 32)) || (w === 128 && hh === 128);
  const slimGuess = () => { const c = document.createElement("canvas"); c.width = w; c.height = hh; const x = c.getContext("2d"); x.drawImage(img, 0, 0); const k = w / 64; return hh !== w / 2 && x.getImageData(54 * k, 25 * k, 1, 1).data[3] === 0; };
  const asTex = () => {
    pushUndo(); const t = S.p.tex; t.ctx.clearRect(0, 0, t.w, t.h); t.ctx.imageSmoothingEnabled = false; t.ctx.drawImage(img, 0, 0, t.w, t.h); t.img = t.ctx.getImageData(0, 0, t.w, t.h); texSync(t); changed("texture");
    toast("テクスチャにしました", "ok");
  };
  const buttons = [{ label: "やめる" }];
  if (S.p) buttons.push({ label: "いまのテクスチャにする", onClick: asTex });
  if (skinLike) {
    buttons.push({ label: "人型モブにする", onClick: () => { const slim = slimGuess(), src = { name: (name || "skin").replace(/\.\w+$/, ""), slim, tex: hh === 32 ? A.legacySkin(img) : texFromSource(img, 64, 64) }; A.setProject(skinToMobFrom(src)); } });
    buttons.push({ label: "スキンとしてひらく", primary: true, onClick: () => A.setProject(A.createProject("skin", null, { name: (name || "skin").replace(/\.\w+$/, ""), image: img, slim: slimGuess() })) });
  }
  modal({ title: "画像を読みこむ", body: h("div", { class: "imgprev" }, h("img", { src: img.src, alt: "", class: "pixel" }), h("p", null, `${name || "画像"}（${w}×${hh}）`), skinLike ? h("p", { class: "sub" }, "スキンの画像のようです。") : h("p", { class: "sub" }, "いまのテクスチャの大きさ（" + (S.p ? `${S.p.tex.w}×${S.p.tex.h}` : "") + "）に合わせて読みこみます。")), buttons });
}
function skinToMobFrom(src) { const old = S.p; S.p = { ...src, kind: "skin" }; const p = skinToMob(); S.p = old; return p; }

// ---------------------------------------------------------------- 使い方
export function helpDialog() {
  const sec = (t, ...k) => h("div", { class: "hsec" }, h("h3", null, t), ...k);
  modal({
    title: "？ BE スタジオの使い方", wide: true,
    body: h("div", { class: "help2" },
      sec("はじめかた（3 ステップ）", h("ol", null, h("li", null, "「📁 プロジェクト」で、スキン・モブ・ブロックのテンプレートをえらぶ"), h("li", null, "「🧊 モデル」で形を作り、「🎨 ペイント」で色をぬり、「🎬 アニメ」で動きをつける（ワンクリックのプリセットあり）"), h("li", null, "「⬇ 書き出す」で .mcaddon / .mcpack / PNG にして、マイクラに入れる"))),
      sec("3D の操作", h("ul", null, h("li", null, "回す：何もないところをドラッグ（右ドラッグでも OK）"), h("li", null, "動かす：ホイールボタンでドラッグ・Shift + ドラッグ"), h("li", null, "近づく：ホイール・2 本指でピンチ"), h("li", null, "スマホ：1 本指でぬる／回す、2 本指で拡大・移動"))),
      sec("BE スタジオならではの便利機能", h("ul", null,
        h("li", null, "🪄 かんたんスキンメーカー：えらぶだけでスキン完成"), h("li", null, "🧩 UV の自動整理：パーツを足しても大きさを変えても、ぬった絵がついてくる"),
        h("li", null, "⇋ 左右対称ペイント：どんなモデルでも、反対側に同じようにぬれる"), h("li", null, "🧱 テクスチャ生成：石・木・金属・布など 28 種類の質感をワンクリック"),
        h("li", null, "⚡ ワンクリックアニメ：歩く・攻撃・ジャンプ・羽ばたき…をボーンの名前から自動で作る"), h("li", null, "🌈 統合版にないイージング（はねる・ぷるん）も、書き出すときに自動で変換"),
        h("li", null, "📦 そのまま使えるアドオン：モブ（動き方・体力・スポーンエッグ）・ブロック（光る・PBR）"), h("li", null, "✅ チェック：同じ名前のボーン・はみ出し・透明なパーツなどを見つけて、自動で直す"),
        h("li", null, "↔ Blockbench（.bbmodel）・glTF・OBJ にも書き出せる／Blockbench・geo.json・mcpack を読みこめる"))),
      sec("ショートカット", h("div", { class: "keys" }, ...[["Ctrl + Z / Y", "元に戻す / やり直す"], ["Ctrl + S", "保存"], ["Ctrl + E", "書き出す"], ["1 / 2 / 3", "モデル / ペイント / アニメ"], ["F", "えらんだものを見る"], ["B E G I N L D R", "ペン・消しゴム・バケツ・スポイト・ノイズ・明るく・暗く・グラデ"], ["[ / ]", "ペンの太さ"], ["X", "2 つの色を入れかえ"], ["K", "左右対称ペイント"], ["Alt + クリック", "色をひろう"], ["W / S", "移動 / サイズ（モデル）"], ["Delete", "消す（モデル）"], ["Shift + D", "複製（モデル）"], ["スペース", "再生（アニメ）・2D の画面をつかんで動かす"]].map(([k, v]) => h("div", null, h("kbd", null, k), h("span", null, v))))),
      sec("保存について", h("p", null, "作ったものは、このブラウザの中に自動で保存されます（ほかの人には見えません）。ブラウザのデータを消すと消えるので、大事なものは「書き出す」でパソコンやスマホに保存してください。")),
      h("p", { class: "credit" }, "© 2026 MaYo（mayo01297）・二次配布禁止　｜　Minecraft は Mojang Studios の商標です。このツールは Mojang・Microsoft とは関係ありません。"),
    ),
  });
}
