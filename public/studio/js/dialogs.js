// =====================================================================
//  BE スタジオ … 小さな窓（はじめる・書き出す・スキンメーカー・テクスチャ…）
//  制作: MaYo (mayo01297)  二次配布禁止
// =====================================================================
import { S, A, emit, changed, pushUndo, select, selCube, listProjects, loadProject, deleteProject, prefGet, prefSet } from "./state.js";
import { h, download, canvasToBytes, sanitizeId, hexToRgb, rgbToHex, jsonStr, r4, readFile, loadImage } from "./util.js";
import { modal, toast, confirmBox, chips, swatches, slider, check, select as selectF, colorInput, btn, ibtn, numField } from "./ui.js";
import { icon } from "./icons.js";
import { TEMPLATES, validate, allCubes, faceRegions, regionRect, texSync, texResize, texScale, makeShape, SHAPES, newBone, newCube, newProject, uniqueBoneName, cubeCenter, fillCubeFlat, FACES, texFromSource, boneByName, makeTexture, relayout } from "./model.js";
import { SKIN_CHOICES, SKIN_COLORS, defaultSkinOpts, randomSkinOpts, generateSkin, makeSkinBones, FACE_STYLES, drawFace } from "./skin.js";
import { MATERIALS, matById, paintCube, fillRect, standalone, adjustHSL, replaceColor, autoColorByName, fillHoles, avgColor } from "./texgen.js";
import { boneRoles, makePreset, evalAnim, animTime } from "./anim.js";
import { geoJSON, animJSON, bbmodel, exportOBJ, exportGLTF, buildEntityAddon, buildBlockAddon, buildSkinPack, readAny, projectFromGeo, projectFromBB, animsFromJSON, BEHAVIORS, zip } from "./io.js";
import { Renderer } from "./render.js";
import * as V from "./vanilla.js";

const KIND_JP = { skin: "スキン", entity: "モブ", block: "ブロック" };
const tname = (t) => t.name.replace(/（.*）/, "");

// ---------------------------------------------------------------- 3D の見本（テンプレートの写真）
const thumbCache = new Map();
function thumbBox(key, make) {
  const box = h("div", { class: "thumb" });
  const fill = () => { const u = thumbCache.get(key); if (u) box.appendChild(h("img", { src: u, alt: "" })); };
  if (thumbCache.has(key)) fill();
  else queue.push(() => { try { const p = make(); const c = p && A.snapshot(160, false, p); if (c) thumbCache.set(key, c.toDataURL()); } catch (e) { /* */ } fill(); }), pump();
  return box;
}
const queue = []; let pumping = false;
function pump() { if (pumping) return; pumping = true; const step = () => { const f = queue.shift(); if (!f) { pumping = false; return; } f(); setTimeout(step, 0); }; setTimeout(step, 0); }
const vkey = () => (V.has() ? "v" + V.info().date : "g");
function card(title, thumb, onClick, o = {}) {
  return h("button", { type: "button", class: "tcard", title: o.hint || title, onclick: onClick }, thumb, h("b", null, title), o.sub ? h("small", null, o.sub) : null);
}
function actCard(ic, title, onClick, hint) { return h("button", { type: "button", class: "tcard act", title: hint || title, onclick: onClick }, icon(ic, 18), h("b", null, title)); }
function tabs(items, cur, onPick) {
  const bar = h("div", { class: "tabs", role: "tablist" });
  for (const [id, label] of items) { const b = h("button", { type: "button", role: "tab", class: id === cur ? "on" : "", onclick: () => { bar.querySelectorAll(".on").forEach((x) => x.classList.remove("on")); b.classList.add("on"); onPick(id); } }, label); bar.appendChild(b); }
  return bar;
}

// ---------------------------------------------------------------- 小さな 3D プレビュー（スキンメーカー）
function miniViewer(canvas, p, o = {}) {
  let r;
  try { r = new Renderer(canvas, { transparent: true }); } catch (e) { return { stop() {}, set() {} }; }
  r.setProject(p); r.opt.grid = false; r.view("iso"); r.frame();
  let run = true, t0 = performance.now(), anim = o.pose ? makePreset(p, o.pose) : null, drag = null;
  if (anim && anim.error) anim = null;
  canvas.addEventListener("pointerdown", (e) => { drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener("pointermove", (e) => { if (!drag) return; r.orbit(e.clientX - drag[0], e.clientY - drag[1]); drag = [e.clientX, e.clientY]; });
  canvas.addEventListener("pointerup", () => (drag = null));
  const tick = (ts) => {
    if (!run) return;
    const t = (ts - t0) / 1000;
    if (!drag) r.cam.yaw += 0.004;
    r.pose = anim ? evalAnim(anim, animTime(anim, t), { life: t }) : null;
    r.draw(); requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return {
    stop() { run = false; const ext = r.gl.getExtension("WEBGL_lose_context"); ext && ext.loseContext(); },
    set(np) { p = np; r.setProject(np); if (o.pose) { anim = makePreset(np, o.pose); if (anim.error) anim = null; } },
  };
}

// ---------------------------------------------------------------- はじめる
export function startDialog(first) {
  let m;
  const open = (p, mode) => { A.setProject(p, mode ? { mode } : {}); m.close(); };
  const recent = listProjects();
  const body = h("div", { class: "start" });
  const area = h("div");
  const notice = vanillaNotice(() => { m.close(); });
  const show = (tab) => {
    area.innerHTML = "";
    const grid = h("div", { class: "tgrid" });
    if (tab === "skin") {
      grid.append(
        card("スキンメーカー", thumbBox("mk", () => skinProj(false, true)), () => { m.close(); skinMakerDialog(true); }, { hint: "髪型や服をえらぶだけで作る" }),
        card("4 ドットのうで", thumbBox("s4" + vkey(), () => A.createProject("skin", null, { slim: false })), () => open(A.createProject("skin", null, { name: "マイスキン", slim: false })), { hint: V.imgSync("skin:steve") ? "スティーブから始める" : "太いうでの形" }),
        card("3 ドットのうで", thumbBox("s3" + vkey(), () => A.createProject("skin", null, { slim: true })), () => open(A.createProject("skin", null, { name: "マイスキン", slim: true })), { hint: V.imgSync("skin:alex") ? "アレックスから始める" : "細いうでの形" }),
        actCard("upload", "画像から", () => { m.close(); A.pickFile(".png"); }, "PNG のスキンを読みこむ"));
      if (S.p && S.p.kind === "skin") grid.append(card("このスキンをモブに", thumbBox("tomob" + S.p.pid + S.p.tex.ver, () => skinToMob()), () => open(skinToMob(), "model"), { hint: "いまのスキンのキャラが、ゲームの中で歩きまわる" }));
    } else if (tab === "entity" || tab === "block") {
      for (const [id, t] of Object.entries(TEMPLATES).filter(([, t]) => t.kind === tab))
        grid.append(card(tname(t), thumbBox(id + (tab === "block" ? vkey() : ""), () => A.createProject(tab, id, {})), () => open(A.createProject(tab, id, { name: tname(t) }), "model"), { hint: t.desc }));
    } else if (tab === "recent") {
      if (!recent.length) area.append(h("div", { class: "empty" }, "まだ作品はありません"));
      for (const r of recent) {
        const th = h("div", { class: "thumb" }, r.thumb ? h("img", { src: r.thumb, alt: "" }) : icon(r.kind === "skin" ? "user" : r.kind === "block" ? "block" : "cube", 28));
        const c = card(r.name, th, async () => { const p = await loadProject(r.pid); if (p) open(p); else toast("読みこめませんでした", "warn"); }, { sub: `${KIND_JP[r.kind] || ""}・${new Date(r.updated).toLocaleDateString("ja-JP", { month: "numeric", day: "numeric" })}` });
        const wrap = h("div", { class: "ritem" + (S.p && S.p.pid === r.pid ? " cur" : "") }, c, h("button", { type: "button", class: "rdel", title: "消す", "aria-label": "消す", onclick: async (e) => { e.stopPropagation(); if (!(await confirmBox(`「${r.name}」を消しますか？（元に戻せません）`, "消す", true))) return; deleteProject(r.pid); wrap.remove(); } }, icon("trash", 14)));
        grid.append(wrap);
      }
    } else if (tab === "open") {
      grid.append(actCard("folder", "ファイルをえらぶ", () => { m.close(); A.pickFile(); }, ".png / .geo.json / .bbmodel / .mcpack / .mcaddon / .animation.json"));
      area.append(h("p", { class: "sub" }, "この画面にファイルをドラッグしても読みこめます。"));
    }
    area.prepend(grid);
  };
  const firstTab = first || !recent.length ? "skin" : "recent";
  body.append(tabs([["skin", "スキン"], ["entity", "モブ"], ["block", "ブロック"], ["recent", "最近"], ["open", "ひらく"]], firstTab, show), notice, area);
  show(firstTab);
  m = modal({ title: first ? "BE スタジオ" : "プロジェクト", body, buttons: [], wide: true });
}
function vanillaNotice(beforeOpen) {
  const has = V.has(), inf = V.info();
  return h("div", { class: "notice2" }, icon("texture", 16),
    h("span", { class: "grow" }, has ? `マイクラ公式のテクスチャ：${inf.edition === "java" ? "Java 版" : "統合版"}・${inf.blocks} 個` : "マイクラ公式のテクスチャを使う（スティーブ・アレックス・ブロック）"),
    btn(has ? "変更" : "読みこむ", () => { beforeOpen && beforeOpen(); vanillaDialog(); }, { cls: "sm" }));
}
function skinProj(slim, gen) { const p = newProject("skin"); p.slim = slim; p.bones = makeSkinBones(slim); p.tex = generateSkin({ ...(gen ? prefGet("skinOpts", null) || defaultSkinOpts() : defaultSkinOpts()), slim }); return p; }
// スキンで「モデル」、ブロックで「アニメ」を押したとき
export function modelChooser(target) {
  const anim = target === "anim";
  let m;
  const go = (p) => { m.close(); A.setProject(p, { mode: anim ? "anim" : "model" }); };
  const grid = h("div", { class: "tgrid" });
  if (S.p.kind === "skin") grid.append(card("このスキンをモブに", thumbBox("tomob" + S.p.pid + S.p.tex.ver, () => skinToMob()), () => go(skinToMob())));
  for (const [id, t] of Object.entries(TEMPLATES).filter(([, t]) => t.kind === "entity" || (!anim && t.kind === "block")))
    grid.append(card(tname(t), thumbBox(id + (t.kind === "block" ? vkey() : ""), () => A.createProject(t.kind, id, {})), () => go(A.createProject(t.kind, id, { name: tname(t) })), { hint: t.desc }));
  m = modal({ title: anim ? "アニメを作る" : "モデルを作る", wide: true, buttons: [{ label: "やめる" }],
    body: h("div", null, h("p", { class: "sub" }, anim ? "ブロックは動かないので、モブを作ります。" : "スキンは形が決まっているので、モブかブロックを新しく作ります。いまの作品は保存されています。"), grid) });
}
function skinToMob() {
  const src = S.p, p = A.createProject("entity", "humanoid", { name: (src.name || "マイスキン") + "のモブ", image: src.tex.canvas });
  if (src.slim) for (const n of ["rightArm", "leftArm"]) { const b = boneByName(p, n); if (b) { const c = b.cubes[0]; c.size[0] = 3; if (n === "rightArm") c.origin[0] = -7; b.pivot[1] = 21.5; } }
  p.autoUV = false;
  return p;
}

// ---------------------------------------------------------------- マイクラ公式のテクスチャ（使う人が自分で読みこむ）
export function vanillaDialog() {
  const stat = h("div", { class: "sub" });
  const refresh = () => { const inf = V.info(); stat.textContent = inf ? `読みこみ済み：${inf.edition === "java" ? "Java 版" : "統合版"}・ブロック ${inf.blocks} 個・スキン ${inf.skins.length ? inf.skins.join(" / ") : "なし"}` : "まだ読みこんでいません"; };
  refresh();
  const run = async (files) => {
    if (!files || !files.length) return;
    try { await V.importFiles([...files], (msg) => (stat.textContent = msg)); refresh(); thumbCache.clear(); emit("vanilla"); toast("公式テクスチャを読みこみました", "ok"); }
    catch (e) { stat.textContent = e.message || "読みこめませんでした"; }
  };
  const pick = (dir) => { const fi = h("input", { type: "file", accept: dir ? null : ".zip,.mcpack", multiple: !!dir }); if (dir) fi.setAttribute("webkitdirectory", ""); fi.addEventListener("change", () => run(fi.files)); fi.click(); };
  modal({
    title: "マイクラ公式のテクスチャ",
    body: h("div", { class: "vstate" },
      h("ol", null, h("li", null, "Mojang 公式の ", h("a", { href: V.OFFICIAL_URL, target: "_blank", rel: "noopener noreferrer" }, "bedrock-samples（GitHub）"), " から、バニラのリソースパック（zip）をダウンロード"), h("li", null, "その zip（または、ひらいたフォルダ）をえらぶ")),
      h("div", { class: "row" }, btn("zip をえらぶ", () => pick(false), { icon: "upload", cls: "accent" }), btn("フォルダをえらぶ", () => pick(true), { icon: "folder" })),
      stat,
      h("p", { class: "sub" }, "画像はこのブラウザの中だけに保存されます（サイトには送られず、ほかの人にも配られません）。Java 版の client.jar の assets でも読めます。")),
    buttons: [{ label: "消す", danger: true, onClick: async () => { await V.clear(); thumbCache.clear(); emit("vanilla"); refresh(); toast("消しました"); return false; } }, { label: "閉じる", primary: true }],
  });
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
      h("div", { class: "mkrow" }, h("div", { class: "lab" }, "うで"), chips([[false, "4 ドット"], [true, "3 ドット"]], o.slim, (v) => { o.slim = v; update(); })),
      col("はだ", "skin", SKIN_COLORS.skin), part("髪型", "hair", SKIN_CHOICES.hair), col("髪の色", "hairColor", SKIN_COLORS.hair),
      part("目", "eyes", SKIN_CHOICES.eyes), col("目の色", "eyeColor", SKIN_COLORS.eye), part("口", "mouth", SKIN_CHOICES.mouth),
      h("div", { class: "mkrow" }, check("ほっぺ", o.blush, (v) => { o.blush = v; update(); })),
      part("上の服", "top", SKIN_CHOICES.top), col("服の色", "topColor", SKIN_COLORS.cloth), col("服の 2 つめの色", "topColor2", SKIN_COLORS.cloth),
      part("下の服", "bottom", SKIN_CHOICES.bottom), col("ズボン・スカートの色", "bottomColor", SKIN_COLORS.cloth),
      part("くつ", "shoes", SKIN_CHOICES.shoes), col("くつの色", "shoesColor", SKIN_COLORS.cloth),
      part("アクセサリー", "acc", SKIN_CHOICES.acc), col("アクセサリーの色", "accColor", SKIN_COLORS.cloth),
      h("div", { class: "mkrow" }, check("陰影", o.shading, (v) => { o.shading = v; update(); }), check("ざらざら", o.noise, (v) => { o.noise = v; update(); })),
    );
  };
  fill();
  const body = h("div", { class: "maker" }, h("div", { class: "mkleft" }, cv, h("div", { class: "row center" }, btn("おまかせ", () => { o = randomSkinOpts(); fill(); update(); }, { icon: "dice" }), btn("最初から", () => { o = defaultSkinOpts(); fill(); update(); }, { icon: "rotate" }))), form);
  modal({
    title: "スキンメーカー", body, wide: true,
    buttons: [{ label: "やめる" }, { label: S.p && S.p.kind === "skin" && !asNew ? "いまのスキンを置きかえる" : "このスキンで始める", primary: true, onClick: () => {
      prefSet("skinOpts", o);
      if (S.p && S.p.kind === "skin" && !asNew) {
        pushUndo(); S.p.slim = o.slim; S.p.bones = makeSkinBones(o.slim); S.p.tex = generateSkin(o); S.p.geomW = S.p.geomH = 64;
        A.R && (A.R.markDirty(), (A.R.texRef = null)); A.TV.fitted = false; changed("model", "texture"); A.applyVisibility(); A.redraw();
      } else A.setProject(A.createProject("skin", null, { name: "マイスキン", slim: o.slim, skinOpts: o }));
    } }],
    onClose: () => viewer && viewer.stop(),
  });
  requestAnimationFrame(() => { viewer = miniViewer(cv, preview, { pose: "walk" }); });
}

// ---------------------------------------------------------------- 自分の画像の一覧（このブラウザに保存。大きすぎる画像はこの間だけ）
const myImgs = [];
let myLoaded = false;
async function loadMine() {
  if (myLoaded) return; myLoaded = true;
  for (const it of prefGet("myTex", [])) { try { myImgs.push({ name: it.name, src: it.src, img: await loadImage(it.src) }); } catch (e) { /* こわれた画像はとばす */ } }
}
function saveMine() { prefSet("myTex", myImgs.filter((x) => x.src.length < 400000).slice(-16).map(({ name, src }) => ({ name, src }))); }
function addMine(done) {
  const fi = h("input", { type: "file", accept: "image/png,image/jpeg,image/webp,image/gif", multiple: true });
  fi.addEventListener("change", async () => {
    let n = 0;
    for (const f of fi.files || []) { try { const src = await readFile(f, "dataurl"); myImgs.push({ name: f.name, src, img: await loadImage(src) }); n++; } catch (e) { toast(`${f.name} を読みこめませんでした`, "warn"); } }
    if (n) { saveMine(); done(true); }
  });
  fi.click();
}

// ---------------------------------------------------------------- テクスチャ（マイクラ公式・自動生成・自分の画像）
export function texgenDialog(o = {}) {
  const sel = selCube();
  let tab = prefGet("texTab", V.has() ? "mc" : "gen");
  let m, chosen = null;   // {img, src, name, tint, id}
  const big = h("canvas", { class: "tgprev", width: 192, height: 192 });
  const drawPrev = (src) => { const x = big.getContext("2d"); x.clearRect(0, 0, 192, 192); if (!src) return; x.imageSmoothingEnabled = false; const fw = src.width, fh = src.height > src.width ? src.width : src.height; for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) x.drawImage(src, 0, 0, fw, fh, i * 64, j * 64, 64, 64); };
  const left = h("div", { class: "tgl" }, big), right = h("div", { class: "tgr" });
  // 自動生成
  let mat = prefGet("texMat", "stone"), color = matById(mat).color, seed = 7, depth = true, outline = false;
  const genImg = () => standalone(mat, 16, { color, seed }).canvas;
  const showGen = () => {
    left.innerHTML = ""; right.innerHTML = "";
    const ci = colorInput(color, (c) => { color = c; upd(); });
    const upd = () => { const c = genImg(); chosen = { img: c, src: c.toDataURL(), name: matById(mat).name, tint: null, gen: true }; drawPrev(c); };
    left.append(big, h("div", { class: "row" }, ci, btn("もよう", () => { seed = Math.floor(Math.random() * 1e6); upd(); }, { icon: "dice", cls: "sm" })), check("立体感", depth, (v) => (depth = v)), check("ふちどり", outline, (v) => (outline = v)));
    const grid = h("div", { class: "matgrid" }, MATERIALS.map((mm) => {
      const b = h("button", { type: "button", class: "mat" + (mm.id === mat ? " on" : ""), onclick: () => { grid.querySelectorAll(".on").forEach((x) => x.classList.remove("on")); b.classList.add("on"); mat = mm.id; color = mm.color; ci.value = color; prefSet("texMat", mat); upd(); } },
        h("img", { src: standalone(mm.id, 16, { color: mm.color, seed: 3 }).canvas.toDataURL(), alt: "" }), h("span", null, mm.name));
      return b;
    }));
    right.append(grid); upd();
  };
  // マイクラ公式
  const showMC = () => {
    left.innerHTML = ""; right.innerHTML = "";
    if (!V.has()) {
      left.append(big); drawPrev(null);
      right.append(h("div", { class: "vstate" }, h("p", { class: "sub" }, "マイクラ公式のテクスチャは、Mojang 公式のパックを一度読みこむと使えます。"), btn("公式テクスチャを読みこむ", () => { m.close(); vanillaDialog(); }, { icon: "upload", cls: "accent" })));
      return;
    }
    const nameLab = h("div", { class: "sub" });
    left.append(big, nameLab);
    const q = h("input", { type: "search", class: "field sm", placeholder: "さがす（例: planks, ore, wool）" });
    const grid = h("div", { class: "matgrid" });
    const pickIt = async (id, label, b) => {
      grid.querySelectorAll(".on").forEach((x) => x.classList.remove("on")); b.classList.add("on");
      const im = await V.img(id); if (!im) return;
      const nm = V.nameOf(id), tint = V.tintFor(nm);
      let src = im;
      if (tint) { const c = document.createElement("canvas"); c.width = im.width; c.height = im.height; const x = c.getContext("2d"); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, c.width, c.height); for (let i = 0; i < d.data.length; i += 4) { d.data[i] = (d.data[i] * tint[0]) / 255; d.data[i + 1] = (d.data[i + 1] * tint[1]) / 255; d.data[i + 2] = (d.data[i + 2] * tint[2]) / 255; } x.putImageData(d, 0, 0); src = c; }
      chosen = { img: im, src: V.url(V.resolve(id)), name: label, tint, id }; drawPrev(src); nameLab.textContent = `${label}（${nm}）`;
    };
    const fillGrid = () => {
      grid.innerHTML = "";
      const term = q.value.trim().toLowerCase(), shown = new Set();
      const add = (id, label) => { const k = V.resolve(id); if (!k || shown.has(k)) return; shown.add(k); const b = h("button", { type: "button", class: "mat", title: V.nameOf(id), onclick: () => pickIt(id, label, b) }, h("img", { src: V.url(k), alt: "", loading: "lazy" }), h("span", null, label)); grid.appendChild(b); };
      for (const [id, jp] of V.COMMON) if (!term || jp.includes(term) || id.includes(term) || (V.ALIAS[id] || []).some((n) => n.includes(term))) add(id, jp);
      let n = 0;
      for (const name of V.blockNames()) { if (n > 400) break; if (term && !name.includes(term)) continue; if (!term && shown.size > 60) break; add(name, name.split("/").pop()); n++; }
      if (!grid.children.length) grid.appendChild(h("div", { class: "empty" }, "見つかりません"));
    };
    q.addEventListener("input", fillGrid);
    right.append(h("div", { class: "search" }, icon("search", 14), q), grid);
    fillGrid();
  };
  // 自分の画像（PNG・JPG）… パーツ・面にはる。「ぴったり」は面いっぱいに合わせる、「くりかえす」は 16 ドット = 1 ブロックでならべる
  let fit = prefGet("myFit", true);
  const showMine = async () => {
    left.innerHTML = ""; right.innerHTML = "";
    await loadMine();
    const nameLab = h("div", { class: "sub" });
    const prev = () => {
      if (!chosen || !chosen.mine) return drawPrev(null);
      if (!fit) return drawPrev(chosen.img);
      const x = big.getContext("2d"), im = chosen.img, s = Math.min(192 / im.width, 192 / im.height);
      x.clearRect(0, 0, 192, 192); x.imageSmoothingEnabled = false; x.drawImage(im, (192 - im.width * s) / 2, (192 - im.height * s) / 2, im.width * s, im.height * s);
    };
    const grid = h("div", { class: "matgrid" });
    const pick = (it, b) => { grid.querySelectorAll(".on").forEach((x) => x.classList.remove("on")); b.classList.add("on"); chosen = { img: it.img, src: it.src, name: it.name, tint: null, mine: true, fit }; nameLab.textContent = `${it.name}（${it.img.width}×${it.img.height}）`; prev(); };
    const fill = (selectLast) => {
      grid.innerHTML = "";
      grid.appendChild(h("button", { type: "button", class: "mat", title: "画像を追加（PNG・JPG）", onclick: () => addMine((n) => fill(n)) }, h("span", { class: "addic" }, icon("plus", 20)), h("span", null, "追加")));
      myImgs.forEach((it, i) => {
        const b = h("button", { type: "button", class: "mat" + (chosen && chosen.src === it.src ? " on" : ""), title: it.name, onclick: () => pick(it, b) }, h("img", { src: it.src, alt: "" }), h("span", null, it.name.replace(/\.\w+$/, "")));
        grid.appendChild(b);
        if (selectLast && i === myImgs.length - 1) pick(it, b);
      });
    };
    left.append(big, nameLab, h("div", { class: "lab" }, "面への合わせ方"),
      chips([[true, "ぴったり"], [false, "くりかえす"]], fit, (v) => { fit = v; prefSet("myFit", v); if (chosen && chosen.mine) chosen.fit = v; prev(); }),
      h("div", { class: "row" }, btn("", () => { if (!chosen || !chosen.mine) return; const i = myImgs.findIndex((x) => x.src === chosen.src); if (i >= 0) myImgs.splice(i, 1); saveMine(); chosen = null; nameLab.textContent = ""; fill(); prev(); }, { icon: "trash", hint: "えらんだ画像を一覧から消す" })));
    right.append(grid);
    fill(); prev();
  };
  const show = (t) => { tab = t; prefSet("texTab", t); chosen = null; (t === "mc" ? showMC : t === "mine" ? showMine : showGen)(); };
  const apply = (target) => {
    if (!chosen) { toast("テクスチャをえらんでください"); return false; }
    if (target === "stamp") { S.stamp = chosen; S.painter.tool = "stamp"; emit("stamp"); emit("tool"); if (S.mode !== "paint") A.setMode("paint"); toast("面をクリックすると、はれます"); return; }
    pushUndo();
    const cubes = target === "sel" && sel ? [sel.cube] : allCubes(S.p).map((x) => x.cube);
    if (chosen.gen) {
      const opts = { color, seed, depth, outline, tile: true };
      if (target === "whole") fillRect(S.p.tex, { x: 0, y: 0, w: S.p.tex.w, h: S.p.tex.h }, mat, { ...opts, k: texScale(S.p), depth: false });
      else for (const c of cubes) paintCube(S.p, c, mat, opts);
      texSync(S.p.tex);
    } else { for (const c of cubes) { const R = faceRegions(c); for (const f of FACES) if (R[f]) V.stampFace(S.p, R[f], f, chosen); } texSync(S.p.tex); }
    emit("texture"); emit("dirty");
  };
  const body = h("div", null, tabs([["mc", "マイクラ"], ["gen", "自動生成"], ["mine", "自分の画像"]], tab, show), h("div", { class: "texgen" }, left, right));
  show(tab);
  const buttons = [{ label: "スタンプにする", onClick: () => apply("stamp") }];
  if (!o.stamp) {
    buttons.push({ label: "全部のパーツに", onClick: () => apply("all") });
    if (sel) buttons.push({ label: `「${sel.cube.name || sel.bone.name}」に`, primary: true, onClick: () => apply("sel") });
  } else buttons[0].primary = true;
  m = modal({ title: "テクスチャ", wide: true, body, buttons });
}

// ---------------------------------------------------------------- 顔
export function faceDialog() {
  let target = selCube();
  if (!target) { const R = boneRoles(S.p); if (R.head && R.head.cubes[0]) target = { bone: R.head, cube: R.head.cubes[0] }; }
  if (!target) { toast("顔をかくパーツ（頭）をえらんでください", "warn"); return; }
  let style = "normal", eye = "#2a2a2a";
  modal({
    title: "顔をかく",
    body: h("div", null, h("p", { class: "sub" }, `「${target.cube.name || target.bone.name}」の前の面`), h("div", { class: "lab" }, "タイプ"), chips(FACE_STYLES, style, (v) => (style = v)),
      h("div", { class: "lab" }, "目の色"), swatches(["#2a2a2a", "#3b6fd1", "#3aa35a", "#c0392b", "#8e44ad", "#e67e22", "#ffffff"], eye, (c) => (eye = c))),
    buttons: [{ label: "やめる" }, { label: "かく", primary: true, onClick: () => { pushUndo(); drawFace(S.p, faceRegions(target.cube).north, style, eye); texSync(S.p.tex); emit("texture"); emit("dirty"); } }],
  });
}

// ---------------------------------------------------------------- 形
function shapeProj(id) {
  const p = newProject("entity"); const b = newBone({ name: "s" }); b.cubes = makeShape(id, SHAPES.find((s) => s.id === id).params).map((c) => newCube(c)); p.bones = [b];
  p.tex = makeTexture(16, 16); p.geomW = p.geomH = 16; relayout(p, new Map(), null); for (const c of b.cubes) fillCubeFlat(p, c, [138, 155, 176]); texSync(p.tex);
  return p;
}
export function shapesDialog() {
  let shape = "cylinder", d = 8, hh = 8, n = 4;
  const grid = h("div", { class: "shapes" });
  for (const s of SHAPES) { const c = card(s.name, thumbBox("shape-" + s.id, () => shapeProj(s.id)), () => { grid.querySelectorAll(".tcard").forEach((x) => (x.style.borderColor = "")); c.style.borderColor = "var(--accent)"; shape = s.id; }); if (s.id === shape) c.style.borderColor = "var(--accent)"; grid.appendChild(c); }
  modal({
    title: "形を追加", wide: true,
    body: h("div", null, grid, h("div", { class: "row" }, numField({ label: "幅", value: d, step: 1, min: 1, max: 48, onInput: (v) => (d = v) }), numField({ label: "高さ", value: hh, step: 1, min: 1, max: 48, onInput: (v) => (hh = v) }), numField({ label: "なめらかさ", value: n, step: 1, min: 2, max: 8, onInput: (v) => (n = v) }))),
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
    } }],
  });
}

// ---------------------------------------------------------------- 色・HD・名前で着色
function selRects() {
  const f = selCube(); if (!f) return null;
  const k = texScale(S.p), R = faceRegions(f.cube);
  return FACES.map((x) => R[x]).filter(Boolean).map((r) => regionRect(r, k));
}
export function adjustDialog() {
  pushUndo();
  const src = new Uint8ClampedArray(S.p.tex.img.data), rects = selRects();
  let dh = 0, ds = 0, dl = 0, done = false;
  const restore = () => { S.p.tex.img.data.set(src); texSync(S.p.tex); emit("texture"); };
  const run = () => { S.p.tex.img.data.set(src); if (rects) rects.forEach((q) => adjustHSL(S.p.tex, src, q, dh, ds, dl)); else adjustHSL(S.p.tex, src, null, dh, ds, dl); texSync(S.p.tex); emit("texture"); };
  modal({
    title: "色かえ",
    body: h("div", null, h("p", { class: "sub" }, rects ? "えらんだパーツだけ" : "テクスチャ全体"),
      slider({ label: "色合い", value: 0, min: -180, max: 180, step: 1, unit: "°", onInput: (v) => { dh = v; run(); } }),
      slider({ label: "あざやかさ", value: 0, min: -1, max: 1, step: 0.02, onInput: (v) => { ds = v; run(); } }),
      slider({ label: "明るさ", value: 0, min: -0.8, max: 0.8, step: 0.02, onInput: (v) => { dl = v; run(); } })),
    buttons: [{ label: "やめる", onClick: restore }, { label: "決定", primary: true, onClick: () => { done = true; emit("dirty"); } }],
    onClose: (v) => { if (!done && v == null) restore(); },
  });
}
export function replaceDialog() {
  let from = rgbToHex(S.painter.color2), to = rgbToHex(S.painter.color), tol = 24;
  modal({
    title: "色の置きかえ",
    body: h("div", null, h("div", { class: "row" }, colorInput(from, (c) => (from = c)), icon("chevron", 16), colorInput(to, (c) => (to = c))),
      slider({ label: "近さ", value: tol, min: 0, max: 120, step: 1, onInput: (v) => (tol = v), hint: "大きいほど、にた色もまとめて" })),
    buttons: [{ label: "やめる" }, { label: "置きかえる", primary: true, onClick: () => { pushUndo(); const rects = selRects(); let n = 0; if (rects) rects.forEach((q) => (n += replaceColor(S.p.tex, hexToRgb(from), hexToRgb(to), tol, q))); else n = replaceColor(S.p.tex, hexToRgb(from), hexToRgb(to), tol); emit("texture"); emit("dirty"); toast(`${n} ドット`); } }],
  });
}
export function hdDialog() {
  const k = texScale(S.p), t = S.p.tex;
  modal({
    title: "細かさ",
    body: h("div", null, h("p", null, `${k} 倍（${t.w}×${t.h}）`), h("p", { class: "sub" }, "2 倍にすると、形はそのままで 1 ドットを 4 つに分けてかけます。")),
    buttons: [
      { label: "やめる" },
      k > 1 ? { label: "もどす", onClick: () => { pushUndo(); S.p.tex = texResize(t, t.w / 2, t.h / 2, "scale"); A.TV.fitted = false; changed("texture"); A.R && (A.R.texRef = null); } } : null,
      t.w * 2 <= 1024 ? { label: "2 倍にする", primary: true, onClick: () => { pushUndo(); S.p.tex = texResize(t, t.w * 2, t.h * 2, "scale"); A.TV.fitted = false; changed("texture"); A.R && (A.R.texRef = null); } } : null,
    ].filter(Boolean),
  });
}
export function autoColorDialog() {
  modal({
    title: "名前で着色",
    body: h("p", { class: "sub" }, "パーツの名前（eye・leaf・wood・stone・metal・gold・glass・lamp・hair・cloth など）から質感をきめてぬります。"),
    buttons: [{ label: "やめる" }, { label: "ぬる", primary: true, onClick: () => { pushUndo(); const n = autoColorByName(S.p, { seed: Math.floor(Math.random() * 1000) }); emit("texture"); emit("dirty"); toast(n ? `${n} 個ぬりました` : "合う名前がありませんでした", n ? "ok" : "warn"); } }],
  });
}

// ---------------------------------------------------------------- チェック
export function checkDialog() {
  const box = h("div", { class: "checks" });
  const fill = () => { box.innerHTML = ""; for (const it of validate(S.p)) box.appendChild(h("div", { class: "ck " + it.lv }, h("span", { class: "dot" }), h("span", { class: "ckm" }, it.msg), it.fix ? btn(it.fixLabel || "直す", () => { fixIssue(it.fix); fill(); }, { cls: "sm" }) : null)); };
  fill();
  modal({ title: "チェック", body: box });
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
      for (const f of FACES) { const r = R[f]; if (!r) continue; const q = regionRect(r, k); for (let y = q.y; y < q.y + q.h && !solid; y++) for (let x = q.x; x < q.x + q.w; x++) { if (p.tex.img.data[(y * p.tex.w + x) * 4 + 3]) { solid = true; break; } } }
      if (!solid) fillCubeFlat(p, cube, [150, 150, 160]);
    }
    texSync(p.tex); changed("texture");
  } else if (fix === "fillHoles") {
    pushUndo();
    const k = texScale(p), rects = [];
    for (const { cube } of allCubes(p)) if (!cube.overlay) { const R = faceRegions(cube); for (const f of FACES) rects.push(regionRect(R[f], k)); }
    fillHoles(p, rects); changed("texture");
  }
}

// ---------------------------------------------------------------- 書き出す
export function exportDialog() {
  const p = S.p, issues = validate(p), errs = issues.filter((x) => x.lv === "error").length, warns = issues.filter((x) => x.lv === "warn").length;
  const meta = { name: p.name, author: prefGet("author", ""), desc: "" };
  const iconPng = async () => { const c = A.snapshot(256); return c ? canvasToBytes(c) : null; };
  const save = async (blob, name, guide) => { download(blob, name); emit("dirty"); if (guide) installGuide(guide, name); else toast(name, "ok"); };
  const png = async () => new Blob([await canvasToBytes(p.tex.canvas)], { type: "image/png" });
  const json = (o) => new Blob([jsonStr(o)], { type: "application/json" });
  let geoFmt = "1.12.0";
  const rows = [];
  const row2 = (ic, title, desc, fn, o = {}) => {
    const b = h("button", { type: "button", class: "b go" + (o.rec ? " accent" : ""), onclick: async () => { b.disabled = true; try { await fn(); } catch (e) { console.error(e); toast("書き出せませんでした: " + e.message, "warn", 5000); } b.disabled = false; } }, icon("download", 15), h("span", null, o.rec ? "ダウンロード" : ""));
    if (!o.rec) b.setAttribute("aria-label", title + " をダウンロード");
    rows.push(h("div", { class: "erow" + (o.rec ? " rec" : "") }, icon(ic, 18), h("div", { class: "et" }, h("b", null, title), desc ? h("small", null, desc) : null), b));
    if (o.extra) rows.push(o.extra);
  };
  const s = p.settings, id = p.ident;
  if (p.kind === "skin") {
    const others = listProjects().filter((x) => x.kind === "skin" && x.pid !== p.pid), pick = new Set();
    row2("image", "スキン PNG", "着せかえ → クラシックスキン → 読みこむ", async () => save(await png(), `${id}.png`, "skinpng"), { rec: true });
    row2("pack", "スキンパック .mcpack", "マイクラでひらくと入る", async () => {
      const skins = [{ name: p.name, png: await canvasToBytes(p.tex.canvas), slim: p.slim }];
      for (const pid of pick) { const q = await loadProject(pid); if (q) skins.push({ name: q.name, png: await canvasToBytes(q.tex.canvas), slim: q.slim }); }
      const { blob } = buildSkinPack(p, { name: meta.name, skins, icon: await iconPng() });
      save(blob, `${sanitizeId(meta.name, id)}.mcpack`, "skinpack");
    }, { extra: others.length ? h("div", { class: "eset" }, h("div", { class: "lab" }, "いっしょに入れる"), others.map((o) => check(o.name, false, (v) => (v ? pick.add(o.pid) : pick.delete(o.pid))))) : null });
  }
  if (p.kind === "entity") {
    const avg = avgColor(p.tex);
    let e1 = s.egg1 || rgbToHex(avg), e2 = s.egg2 || rgbToHex(avg.map((v) => (v > 128 ? v * 0.45 : Math.min(255, v * 1.8 + 40))));
    const extra = h("div", { class: "eset" }, selectF("動き方", BEHAVIORS, s.behavior, (v) => (s.behavior = v)),
      h("div", { class: "row" }, numField({ label: "体力", value: s.health, step: 1, min: 1, max: 1000, onInput: (v) => (s.health = v) }), numField({ label: "速さ", value: s.speed, step: 0.05, min: 0, max: 2, onInput: (v) => (s.speed = v) })),
      h("div", { class: "row" }, numField({ label: "攻撃", value: s.damage, step: 1, min: 0, max: 100, onInput: (v) => (s.damage = v) }), numField({ label: "大きさ", value: s.scale, step: 0.1, min: 0.1, max: 10, onInput: (v) => (s.scale = v) })),
      h("div", { class: "row" }, check("火に強い", s.fireproof, (v) => (s.fireproof = v)), check("こわれない（置物）", s.invincible, (v) => (s.invincible = v))),
      h("div", { class: "row" }, h("span", { class: "lab", style: { margin: 0 } }, "スポーンエッグ"), colorInput(e1, (c) => (e1 = s.egg1 = c)), colorInput(e2, (c) => (e2 = s.egg2 = c))));
    row2("pack", "アドオン .mcaddon", "スポーンエッグで出せるモブ", async () => { const r = await buildEntityAddon(p, { ...meta, egg1: e1, egg2: e2, icon: await iconPng(), fmt: geoFmt }); save(r.blob, `${sanitizeId(meta.name, id)}_v${r.ver.join("_")}.mcaddon`, "addon"); }, { rec: true, extra });
    row2("layers", "リソースパック .mcpack", "見た目だけ", async () => { const r = await buildEntityAddon(p, { ...meta, egg1: e1, egg2: e2, icon: await iconPng(), bp: false }); save(r.blob, `${sanitizeId(meta.name, id)}_RP.mcpack`, "pack"); });
    row2("film", "アニメ .animation.json", "", async () => save(json(animJSON(p)), `${id}.animation.json`));
  }
  if (p.kind === "block") {
    const extra = h("div", { class: "eset" },
      h("div", { class: "row" }, numField({ label: "かたさ", value: s.hardness, step: 0.5, min: 0, max: 60, onInput: (v) => (s.hardness = v), hint: "こわす秒数" }), numField({ label: "光", value: s.light, step: 1, min: 0, max: 15, onInput: (v) => (s.light = v) })),
      selectF("音", [["stone", "石"], ["wood", "木"], ["grass", "草"], ["gravel", "砂利"], ["sand", "砂"], ["glass", "ガラス"], ["metal", "金属"], ["cloth", "布"], ["lantern", "ランタン"], ["amethyst_block", "アメジスト"]], s.sound, (v) => (s.sound = v)),
      check("通りぬけられる", s.noCollision, (v) => (s.noCollision = v)),
      check("PBR（バイブラントビジュアル・RTX）", s.pbr, (v) => (s.pbr = v)),
      h("div", { class: "row" }, slider({ label: "金属", value: s.metal || 0, min: 0, max: 1, step: 0.05, onInput: (v) => (s.metal = v) }), slider({ label: "ザラザラ", value: s.rough ?? 0.8, min: 0, max: 1, step: 0.05, onInput: (v) => (s.rough = v) })));
    row2("pack", "アドオン .mcaddon", "クリエイティブの「建築」に出るブロック", async () => { const r = await buildBlockAddon(p, { ...meta, icon: await iconPng(), noCollision: s.noCollision }); save(r.blob, `${sanitizeId(meta.name, id)}_v${r.ver.join("_")}.mcaddon`, "addon"); }, { rec: true, extra });
  }
  row2("cube", "モデル .geo.json", "", async () => save(json(geoJSON(p, geoFmt)), `${id}.geo.json`), { extra: h("div", { class: "eset" }, selectF("形式", [["1.12.0", "1.12.0"], ["1.16.0", "1.16.0"], ["1.21.0", "1.21.0"]], geoFmt, (v) => (geoFmt = v))) });
  if (p.kind !== "skin") row2("image", "テクスチャ PNG", "", async () => save(await png(), `${id}.png`));
  row2("link", "Blockbench .bbmodel", "Blockbench で続きを作る", async () => save(json(bbmodel(p)), `${id}.bbmodel`));
  row2("shapes", "glTF .gltf", "Blender・Unity など（アニメつき）", async () => save(await exportGLTF(p), `${id}.gltf`));
  row2("shapes", "OBJ .zip", "3D ソフト・3D プリント", async () => save(await exportOBJ(p), `${id}_obj.zip`));
  if (p.kind !== "skin") row2("folder", "まとめて .zip", "geo・アニメ・PNG・bbmodel", async () => save(zip([
    { name: `${id}.geo.json`, data: jsonStr(geoJSON(p, geoFmt)) }, ...(p.anims.length ? [{ name: `${id}.animation.json`, data: jsonStr(animJSON(p)) }] : []),
    { name: `${id}.png`, data: await canvasToBytes(p.tex.canvas) }, { name: `${id}.bbmodel`, data: jsonStr(bbmodel(p)) }]), `${id}_files.zip`));
  const body = h("div", null,
    h("div", { class: "emeta" },
      h("label", { class: "selw" }, h("span", null, "表示名"), h("input", { type: "text", class: "field sm", value: meta.name, oninput: (e) => (meta.name = e.target.value || p.name) })),
      h("label", { class: "selw" }, h("span", null, "作った人"), h("input", { type: "text", class: "field sm", value: meta.author, oninput: (e) => { meta.author = e.target.value; prefSet("author", meta.author); } })),
      h("div", { class: "eid" }, `${p.ns}:${p.ident}`)),
    h("div", { class: "ewarn " + (errs ? "error" : warns ? "warn" : "ok") }, h("span", { class: "grow" }, errs || warns ? `問題 ${errs}・注意 ${warns}` : "チェック OK"), errs || warns ? btn("見る", () => checkDialog(), { cls: "sm" }) : null),
    h("div", { class: "elist" }, rows));
  modal({ title: "書き出す", body, wide: true, buttons: [] });
}
function installGuide(kind, name) {
  const steps = {
    addon: ["ファイルをひらく（スマホは「Minecraft でひらく」）", "ワールドの設定 → ビヘイビアパック・リソースパックで有効にする", "クリエイティブの持ち物から出す"],
    pack: ["ファイルをひらく", "ワールドの設定 → リソースパックで有効にする"],
    skinpack: ["ファイルをひらく", "着せかえ → クラシックスキンに出ます"],
    skinpng: ["着せかえ → クラシックスキン → 所有済み → インポート", `「${name}」をえらぶ（うで：${S.p && S.p.slim ? "細い" : "太い"}）`],
  }[kind];
  modal({ title: "ゲームに入れる", body: h("div", null, h("p", { class: "sub" }, name), h("ol", { class: "guide" }, steps.map((s) => h("li", null, s))), kind === "addon" ? h("p", { class: "sub" }, "書き出すたびにバージョンが上がるので、入れなおすと新しい版になります。") : null) });
}

// ---------------------------------------------------------------- ファイルを読みこむ
export async function openFile(file) {
  let res;
  try { res = await readAny(file); } catch (e) { toast(e.message || "読みこめませんでした", "warn", 5000); return; }
  if (res.type === "image") return openImage(res.image, res.name);
  if (res.type === "bbmodel") { A.setProject(await projectFromBB(res.json), { mode: "model" }); return; }
  if (res.type === "anim") {
    if (!S.p || S.p.kind !== "entity") { toast("アニメはモブに読みこめます", "warn"); return; }
    const list = animsFromJSON(res.json, S.p);
    if (!list.length) { toast("合うボーンがありませんでした", "warn"); return; }
    pushUndo(); S.p.anims.push(...list); S.anim.id = list[0].id; emit("anim"); A.setMode("anim", true);
    toast(`アニメ ${list.length} 個`, "ok"); return;
  }
  if (res.type === "geo") return chooseGeo(res.geos, []);
  if (res.type === "pack") return chooseGeo(res.geos, res.anims);
  if (res.type === "skinpack" || res.type === "images") {
    const items = res.type === "skinpack" ? res.skins : res.images;
    if (!items.length) { toast("画像が見つかりませんでした", "warn"); return; }
    const m = modal({ title: res.type === "skinpack" ? "スキンをえらぶ" : "画像をえらぶ", wide: true, buttons: [{ label: "やめる" }],
      body: h("div", { class: "pickgrid" }, items.map((s) => h("button", { type: "button", class: "pick", onclick: () => { m.close(); res.type === "skinpack" ? A.setProject(A.createProject("skin", null, { name: s.name, image: s.image, slim: s.slim })) : openImage(s.image, s.name); } }, h("img", { src: s.image.src, alt: "" }), h("span", null, s.name)))) });
  }
}
function chooseGeo(geos, anims) {
  const open = async (g, kind) => {
    const p = projectFromGeo(g, kind);
    if (g.texture) p.tex = texFromSource(g.texture);
    else { const { templateTexture } = await import("./texgen.js"); templateTexture(p, {}); }
    for (const a of anims || []) p.anims.push(...animsFromJSON(a, p));
    A.setProject(p, { mode: "model" });
  };
  let kind = "entity";
  const m = modal({ title: "モデルをえらぶ", buttons: [{ label: "やめる" }],
    body: h("div", null, chips([["entity", "モブ"], ["block", "ブロック"]], kind, (v) => (kind = v)),
      h("div", { class: "pickgrid list" }, geos.map((g) => h("button", { type: "button", class: "pick", onclick: () => { m.close(); open(g, kind); } }, h("b", null, g.id), h("small", null, `ボーン ${g.bones.length}・${g.tw || "?"}×${g.th || "?"}`))))) });
}
function openImage(img, name) {
  const w = img.width, hh = img.height, skinLike = (w === 64 && (hh === 64 || hh === 32)) || (w === 128 && hh === 128);
  const slimGuess = () => { const c = document.createElement("canvas"); c.width = w; c.height = hh; const x = c.getContext("2d"); x.drawImage(img, 0, 0); const k = w / 64; return hh !== w / 2 && x.getImageData(54 * k, 25 * k, 1, 1).data[3] === 0; };
  const nm = (name || "skin").replace(/\.\w+$/, "");
  const buttons = [{ label: "やめる" }];
  if (S.p) buttons.push({ label: "テクスチャを差し替え", primary: !skinLike, onClick: () => A.replaceTexture(img, name) });
  if (skinLike) {
    buttons.push({ label: "人型モブにする", onClick: () => { const old = S.p; S.p = { name: nm, slim: slimGuess(), tex: hh === 32 ? A.legacySkin(img) : texFromSource(img, 64, 64), kind: "skin" }; const p = skinToMob(); S.p = old; A.setProject(p, { mode: "model" }); } });
    buttons.push({ label: "スキンとしてひらく", primary: true, onClick: () => A.setProject(A.createProject("skin", null, { name: nm, image: img, slim: slimGuess() })) });
  }
  modal({ title: "画像", body: h("div", { class: "imgprev" }, h("img", { src: img.src, alt: "" }), h("p", { class: "sub" }, `${name || ""}（${w}×${hh}）`)), buttons });
}

// ---------------------------------------------------------------- 使い方
export function helpDialog() {
  const sec = (t, ...k) => [h("h3", null, t), ...k];
  modal({
    title: "使い方", wide: true,
    body: h("div", { class: "help2" },
      sec("はじめかた", h("ol", null, h("li", null, "左上のフォルダから、スキン・モブ・ブロックをえらぶ"), h("li", null, "モデル（形）→ ペイント（色）→ アニメ（動き）"), h("li", null, "右上の「書き出す」で .mcaddon・.mcpack・PNG にする"))),
      sec("3D の操作", h("ul", null, h("li", null, "回す：何もないところをドラッグ・右ドラッグ"), h("li", null, "動かす：ホイールボタン・Shift + ドラッグ"), h("li", null, "近づく：ホイール・2 本指"))),
      sec("マイクラ公式のテクスチャ", h("p", { class: "sub" }, "Mojang 公式のバニラのリソースパックを一度読みこむと、本物のスティーブ・アレックスから始めたり、ブロックのテクスチャをスタンプではれます。画像はこのブラウザの中だけに保存されます。"), btn("読みこむ", () => vanillaDialog(), { icon: "upload", cls: "sm" })),
      sec("ショートカット", h("div", { class: "keys" }, ...[["Ctrl + Z / Y", "元に戻す / やり直す"], ["Ctrl + S", "保存"], ["Ctrl + E", "書き出す"], ["1 / 2 / 3", "モデル / ペイント / アニメ"], ["F", "えらんだものを見る"], ["V B E G I N L D R T", "ペイントのツール"], ["[ / ]", "ペンの太さ"], ["X", "色を入れかえ"], ["K", "左右対称"], ["Alt + クリック", "色をひろう"], ["W / S", "移動 / サイズ"], ["Delete", "消す"], ["Shift + D", "複製"], ["スペース", "再生"]].map(([k, v]) => h("div", null, h("kbd", null, k), h("span", null, v))))),
      sec("保存", h("p", { class: "sub" }, "作品はこのブラウザに自動で保存されます。大事なものは書き出して保存してください。")),
      h("p", { class: "credit" }, "© 2026 MaYo（mayo01297）・二次配布禁止　Minecraft は Mojang Studios の商標です。このツールは Mojang・Microsoft とは関係ありません。"),
    ),
  });
}
