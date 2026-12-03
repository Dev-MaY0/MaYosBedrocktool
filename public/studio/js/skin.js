// =====================================================================
//  BE スタジオ … スキン（プレイヤーの形・かんたんスキンメーカー・顔をかく）
//  制作: MaYo (mayo01297)  二次配布禁止
// =====================================================================
import { FACES, newCube, faceRegions, regionRect, makeTexture, texSync, setPx, getPx, bonesFromTemplate, texScale } from "./model.js";
import { hexToRgb, shade, mixRgb, rng, clamp } from "./util.js";

// ---------------------------------------------------------------- プレイヤーの形（64×64）
export function skinTemplate(slim) {
  const aw = slim ? 3 : 4, ay = slim ? 21.5 : 22;
  const B = (name, parent, pivot, cube) => ({ name, parent, pivot, cubes: [cube] });
  return [
    B("body", null, [0, 24, 0], { origin: [-4, 12, -2], size: [8, 12, 4], uv: [16, 16] }),
    B("jacket", "body", [0, 24, 0], { origin: [-4, 12, -2], size: [8, 12, 4], uv: [16, 32], inflate: 0.25, overlay: true }),
    B("head", "body", [0, 24, 0], { origin: [-4, 24, -4], size: [8, 8, 8], uv: [0, 0] }),
    B("hat", "head", [0, 24, 0], { origin: [-4, 24, -4], size: [8, 8, 8], uv: [32, 0], inflate: 0.5, overlay: true }),
    B("rightArm", "body", [-5, ay, 0], { origin: [slim ? -7 : -8, 12, -2], size: [aw, 12, 4], uv: [40, 16] }),
    B("rightSleeve", "rightArm", [-5, ay, 0], { origin: [slim ? -7 : -8, 12, -2], size: [aw, 12, 4], uv: [40, 32], inflate: 0.25, overlay: true }),
    B("leftArm", "body", [5, ay, 0], { origin: [4, 12, -2], size: [aw, 12, 4], uv: [32, 48] }),
    B("leftSleeve", "leftArm", [5, ay, 0], { origin: [4, 12, -2], size: [aw, 12, 4], uv: [48, 48], inflate: 0.25, overlay: true }),
    B("rightLeg", null, [-1.9, 12, 0], { origin: [-3.9, 0, -2], size: [4, 12, 4], uv: [0, 16] }),
    B("rightPants", "rightLeg", [-1.9, 12, 0], { origin: [-3.9, 0, -2], size: [4, 12, 4], uv: [0, 32], inflate: 0.25, overlay: true }),
    B("leftLeg", null, [1.9, 12, 0], { origin: [-0.1, 0, -2], size: [4, 12, 4], uv: [16, 48] }),
    B("leftPants", "leftLeg", [1.9, 12, 0], { origin: [-0.1, 0, -2], size: [4, 12, 4], uv: [0, 48], inflate: 0.25, overlay: true }),
  ];
}
export const makeSkinBones = (slim) => bonesFromTemplate(skinTemplate(slim));
export const SKIN_GROUPS = {
  head: { jp: "頭", bones: ["head", "hat"] }, body: { jp: "体", bones: ["body", "jacket"] },
  rightArm: { jp: "右うで", bones: ["rightArm", "rightSleeve"] }, leftArm: { jp: "左うで", bones: ["leftArm", "leftSleeve"] },
  rightLeg: { jp: "右あし", bones: ["rightLeg", "rightPants"] }, leftLeg: { jp: "左あし", bones: ["leftLeg", "leftPants"] },
};
export function skinGroupOf(boneName) { for (const g in SKIN_GROUPS) if (SKIN_GROUPS[g].bones.includes(boneName)) return g; return null; }

// 面ごとの UV（スキンの形）
const REG = {};
function regions(slim) {
  const key = slim ? "a" : "s";
  if (!REG[key]) { REG[key] = {}; for (const t of skinTemplate(slim)) REG[key][t.name] = faceRegions(newCube(t.cubes[0])); }
  return REG[key];
}

// ---------------------------------------------------------------- スティーブ ⇄ アレックス（うでの太さ）
export function convertSlim(p, toSlim) {
  if (!!p.slim === !!toSlim) return;
  const k = texScale(p), from = regions(!!p.slim), to = regions(!!toSlim), t = p.tex;
  const src = new ImageData(new Uint8ClampedArray(t.img.data), t.w, t.h);
  const get = (x, y) => { const i = (y * t.w + x) * 4; return [src.data[i], src.data[i + 1], src.data[i + 2], src.data[i + 3]]; };
  for (const part of ["rightArm", "rightSleeve", "leftArm", "leftSleeve"]) {
    for (const f of FACES) { const q = regionRect(from[part][f], k); for (let y = 0; y < q.h; y++) for (let x = 0; x < q.w; x++) setPx(t, q.x + x, q.y + y, [0, 0, 0, 0]); }
    for (const f of FACES) {
      const a = regionRect(from[part][f], k), b = regionRect(to[part][f], k);
      for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
        const sx = Math.min(a.w - 1, Math.floor((x * a.w) / b.w + (b.w > a.w ? 0 : 0)));
        setPx(t, b.x + x, b.y + y, get(a.x + (b.w < a.w ? Math.min(x, a.w - 1) : sx), a.y + Math.min(y, a.h - 1)));
      }
    }
  }
  texSync(t);
  p.slim = !!toSlim;
}

// ---------------------------------------------------------------- かんたんスキンメーカー
export const SKIN_CHOICES = {
  hair: [["short", "ショート"], ["bob", "ボブ"], ["long", "ロング"], ["spiky", "ツンツン"], ["pony", "ポニーテール"], ["bald", "なし"]],
  eyes: [["normal", "ふつう"], ["anime", "アニメ"], ["smile", "にっこり"], ["cool", "クール"], ["sleepy", "ねむそう"], ["dot", "てん"]],
  mouth: [["none", "なし"], ["smile", "にこっ"], ["open", "あいてる"], ["cat", "ねこ口"], ["frown", "むっ"]],
  top: [["tshirt", "Tシャツ"], ["hoodie", "パーカー"], ["jacket", "ジャケット"], ["suit", "スーツ"], ["dress", "ワンピース"], ["tank", "タンクトップ"], ["armor", "よろい"]],
  bottom: [["long", "長ズボン"], ["jeans", "ジーンズ"], ["shorts", "短パン"], ["skirt", "スカート"]],
  shoes: [["sneakers", "スニーカー"], ["boots", "ブーツ"], ["none", "はだし"]],
  acc: [["none", "なし"], ["glasses", "メガネ"], ["sunglasses", "サングラス"], ["headphones", "ヘッドホン"], ["cap", "キャップ"], ["crown", "王冠"], ["mask", "マスク"], ["scarf", "マフラー"], ["horns", "つの"]],
};
export const SKIN_COLORS = {
  skin: ["#f6d7b9", "#eec19c", "#d9a066", "#b27a4f", "#8d5a3b", "#5c3a24", "#f3ebe3", "#9ccf8f"],
  hair: ["#3b2a1e", "#1c1c22", "#6b4423", "#c9a15b", "#eadcae", "#b5482f", "#e07aa6", "#5aa0e0", "#8a5ae0", "#eeeeee"],
  eye: ["#3b6fd1", "#2a2a2a", "#6b4423", "#3aa35a", "#c0392b", "#8e44ad", "#e67e22", "#20b2aa"],
  cloth: ["#e74c3c", "#e67e22", "#f1c40f", "#2ecc71", "#1abc9c", "#3498db", "#2c3e50", "#9b59b6", "#ecf0f1", "#7f8c8d", "#34495e", "#c0392b", "#ff8fb1", "#8b5a2b", "#222222"],
};
export function defaultSkinOpts() {
  return { slim: false, skin: "#f6d7b9", hair: "short", hairColor: "#3b2a1e", eyes: "normal", eyeColor: "#3b6fd1", mouth: "smile", blush: false,
    top: "hoodie", topColor: "#ff7a18", topColor2: "#ffffff", bottom: "jeans", bottomColor: "#34495e", shoes: "sneakers", shoesColor: "#ecf0f1",
    acc: "none", accColor: "#222222", shading: true, noise: true, seed: 1 };
}
export function randomSkinOpts(seed = Math.floor(Math.random() * 1e9)) {
  const r = rng(seed), pick = (a) => a[Math.floor(r() * a.length)];
  return { slim: r() < 0.4, skin: pick(SKIN_COLORS.skin.slice(0, 6)), hair: pick(SKIN_CHOICES.hair)[0], hairColor: pick(SKIN_COLORS.hair), eyes: pick(SKIN_CHOICES.eyes)[0], eyeColor: pick(SKIN_COLORS.eye),
    mouth: pick(SKIN_CHOICES.mouth)[0], blush: r() < 0.35, top: pick(SKIN_CHOICES.top)[0], topColor: pick(SKIN_COLORS.cloth), topColor2: pick(SKIN_COLORS.cloth),
    bottom: pick(SKIN_CHOICES.bottom)[0], bottomColor: pick(SKIN_COLORS.cloth), shoes: pick(SKIN_CHOICES.shoes.slice(0, 2))[0], shoesColor: pick(SKIN_COLORS.cloth),
    acc: r() < 0.5 ? "none" : pick(SKIN_CHOICES.acc)[0], accColor: pick(SKIN_COLORS.cloth), shading: true, noise: true, seed };
}

export function generateSkin(o) {
  const slim = !!o.slim, R = regions(slim), t = makeTexture(64, 64), rnd = rng(o.seed || 1);
  const S = hexToRgb(o.skin), HC = hexToRgb(o.hairColor), E = hexToRgb(o.eyeColor), T1 = hexToRgb(o.topColor), T2 = hexToRgb(o.topColor2), BC = hexToRgb(o.bottomColor), SH = hexToRgb(o.shoesColor), AC = hexToRgb(o.accColor);
  const DARK = [30, 24, 28, 255], WHITE = [245, 245, 245, 255], CLEAR = [0, 0, 0, 0];
  const put = (part, f, x, y, c) => { const r = R[part][f]; if (x < 0 || y < 0 || x >= r.w || y >= r.h || !c) return; setPx(t, r.u + x, r.v + y, c); };
  const face = (part, f, fn) => { const r = R[part][f]; for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) { const c = fn(x, y, r.w, r.h); if (c) setPx(t, r.u + x, r.v + y, c); } };
  const all = (part, fn, faces = FACES) => faces.forEach((f) => face(part, f, (x, y, w, hh) => fn(x, y, w, hh, f)));
  const SIDES = ["north", "east", "south", "west"];
  // 横の面で「後ろ側」かどうか（0 = 前, 1 = 後ろ）
  const back = (f, x, w) => (f === "east" ? 1 - x / Math.max(1, w - 1) : f === "west" ? x / Math.max(1, w - 1) : f === "south" ? 1 : 0);
  const lighter = (c, k) => shade(c, k);

  // 1. はだ
  for (const part of ["head", "body", "rightArm", "leftArm", "rightLeg", "leftLeg"]) all(part, () => S.slice());

  // 2. 髪
  const hair = o.hair;
  if (hair !== "bald") {
    const HL = lighter(HC, 0.22), HD = lighter(HC, -0.3);
    const hp = (x, y) => ((x * 7 + y * 3 + (o.seed || 1)) % 5 === 0 ? HL : (x + y * 5) % 7 === 0 ? HD : HC);
    face("head", "up", (x, y) => hp(x, y));
    const frontRows = hair === "spiky" ? 1 : 2;
    face("head", "north", (x, y) => {
      if (y < frontRows) return hp(x, y);
      if (hair === "spiky" && y === 1) return x % 2 === 0 ? hp(x, y) : null;
      if (y === 2 && (x === 0 || x === 7)) return HD;
      if ((hair === "bob" || hair === "long") && (x === 0 || x === 7) && y <= (hair === "long" ? 7 : 6)) return HD;
      return null;
    });
    for (const f of ["east", "west"]) face("head", f, (x, y, w) => {
      const b = back(f, x, w);
      if (y < 3) return hp(x, y);
      if (hair === "long" && b > 0.25) return y === 7 ? HD : hp(x, y);
      if (hair === "bob" && b > 0.3 && y < 7) return y === 6 ? HD : hp(x, y);
      if ((hair === "short" || hair === "pony" || hair === "spiky") && b > 0.55 && y < 5) return y === 4 ? HD : hp(x, y);
      return null;
    });
    const backRows = hair === "long" ? 8 : hair === "bob" ? 7 : 6;
    face("head", "south", (x, y) => (y < backRows ? (y === backRows - 1 ? HD : hp(x, y)) : null));
    // 外側の髪（ボリューム）
    face("hat", "up", (x, y) => (hair === "spiky" ? ((x + y) % 2 === 0 ? HL : HC) : (x + y) % 3 === 0 ? HL : null));
    if (hair === "spiky") {
      for (const f of SIDES) face("hat", f, (x, y) => (y === 0 ? HC : y === 1 && x % 2 === 0 ? HD : null));
    }
    if (hair === "long") {
      face("hat", "south", (x, y) => (y >= 1 ? (y === 7 ? HD : hp(x, y + 1)) : null));
      face("jacket", "south", (x, y) => (y < 4 ? (y === 3 ? HD : hp(x, y)) : null));
    }
    if (hair === "pony") {
      face("hat", "south", (x, y) => (x >= 3 && x <= 4 && y >= 2 ? (y === 2 ? HD : hp(x, y)) : null));
      face("jacket", "south", (x, y) => (x >= 3 && x <= 4 && y < 4 ? hp(x, y) : null));
    }
  }

  // 3. 顔
  const ey = 4;
  const eyePair = (fn) => { for (const [x0, flip] of [[1, false], [5, true]]) fn(x0, flip); };
  const pn = (x, y, c) => put("head", "north", x, y, c);
  if (o.eyes === "normal") eyePair((x0, flip) => { pn(x0, ey, flip ? E : WHITE); pn(x0 + 1, ey, flip ? WHITE : E); });
  else if (o.eyes === "anime") eyePair((x0, flip) => { pn(x0, ey - 1, shade(E, -0.55)); pn(x0 + 1, ey - 1, shade(E, -0.55)); pn(x0, ey, flip ? E : WHITE); pn(x0 + 1, ey, flip ? WHITE : E); if (!flip) pn(x0, ey, lighter(E, 0.55)); else pn(x0 + 1, ey, lighter(E, 0.55)); pn(x0 + (flip ? 0 : 1), ey, E); });
  else if (o.eyes === "smile") eyePair((x0) => { pn(x0, ey, DARK); pn(x0 + 1, ey, DARK); });
  else if (o.eyes === "cool") eyePair((x0, flip) => { pn(x0, ey - 1, shade(HC, -0.2)); pn(x0 + 1, ey - 1, shade(HC, -0.2)); pn(x0, ey, flip ? E : WHITE); pn(x0 + 1, ey, flip ? WHITE : E); });
  else if (o.eyes === "sleepy") eyePair((x0) => { pn(x0, ey - 1, shade(S, -0.22)); pn(x0 + 1, ey - 1, shade(S, -0.22)); pn(x0, ey, shade(E, -0.35)); pn(x0 + 1, ey, shade(E, -0.35)); });
  else if (o.eyes === "dot") { pn(2, ey, DARK); pn(5, ey, DARK); }
  if (o.eyes === "normal" && o.hair !== "spiky") eyePair((x0) => { pn(x0, 3, shade(HC, -0.1)); pn(x0 + 1, 3, shade(HC, -0.1)); });
  const MD = shade(S, -0.38);
  if (o.mouth === "smile") { pn(3, 6, MD); pn(4, 6, MD); pn(2, 5, shade(S, -0.2)); pn(5, 5, shade(S, -0.2)); }
  else if (o.mouth === "open") { pn(3, 6, [122, 42, 48, 255]); pn(4, 6, [122, 42, 48, 255]); pn(3, 5, shade(S, -0.25)); pn(4, 5, shade(S, -0.25)); }
  else if (o.mouth === "cat") { pn(3, 5, MD); pn(4, 5, MD); pn(2, 6, MD); pn(5, 6, MD); }
  else if (o.mouth === "frown") { for (let x = 2; x <= 5; x++) pn(x, 6, MD); }
  if (o.blush) { const P = mixRgb(S, [255, 120, 140, 255], 0.45); pn(0, 5, P); pn(1, 5, P); pn(6, 5, P); pn(7, 5, P); }

  // 4. 上の服
  const top = o.top, T1d = shade(T1, -0.22), T1l = lighter(T1, 0.12);
  if (top !== "armor") all("body", () => T1.slice());
  const sleeve = (rows, col, cuff) => { for (const arm of ["rightArm", "leftArm"]) all(arm, (x, y, w, hh, f) => { if (f === "up") return col; if (f === "down") return null; if (y < rows) return cuff && y === rows - 1 ? shade(col, -0.2) : col; return null; }); };
  if (top === "tshirt") { sleeve(4, T1); put("body", "north", 3, 0, S); put("body", "north", 4, 0, S); }
  else if (top === "tank") {
    for (const f of ["north", "south"]) face("body", f, (x, y) => (y < 2 && !(x === 1 || x === 2 || x === 5 || x === 6) ? S : null));
  } else if (top === "hoodie") {
    sleeve(10, T1, true);
    for (const x of [2, 5]) for (let y = 1; y <= 5; y++) put("body", "north", x, y, y === 5 ? shade(T2, -0.15) : T2);
    for (let x = 1; x <= 6; x++) for (let y = 7; y <= 9; y++) put("body", "north", x, y, y === 7 ? shade(T1, -0.28) : T1d);
    face("body", "south", (x, y) => (y < 3 ? (y === 2 ? T1d : shade(T1, -0.1)) : null));
  } else if (top === "jacket" || top === "suit") {
    sleeve(10, T1, true);
    const inner = top === "suit" ? WHITE : T2;
    face("body", "north", (x, y) => (x >= 2 && x <= 5 ? inner : null));
    if (top === "suit") for (let y = 0; y <= 8; y++) { put("body", "north", 3, y, T2); put("body", "north", 4, y, y === 0 ? shade(T2, -0.2) : T2); }
    for (const f of SIDES) face("jacket", f, (x, y) => (f === "north" && x >= 2 && x <= 5 ? (y < 4 && (x === 2 || x === 5) ? T1l : null) : y === 11 ? T1d : T1l));
    for (const sl of ["rightSleeve", "leftSleeve"]) all(sl, (x, y, w, hh, f) => (f === "up" ? T1l : f === "down" ? null : y < 10 ? (y === 9 ? T1d : T1l) : null));
  } else if (top === "dress") {
    sleeve(3, T1);
    for (let x = 0; x < 8; x++) put("body", "north", x, 7, T2);
    for (let x = 0; x < 8; x++) put("body", "south", x, 7, T2);
    for (let x = 2; x <= 5; x++) put("body", "north", x, 0, WHITE);
  } else if (top === "armor") {
    const M = T1, Md = shade(M, -0.3), Ml = lighter(M, 0.25);
    all("body", (x, y, w, hh, f) => (y === 5 || y === 10 ? Md : (x === 1 && y < 5) || (y === 1 && f === "north") ? Ml : M));
    for (const arm of ["rightArm", "leftArm"]) all(arm, (x, y, w, hh, f) => (f === "down" ? Md : y >= 10 ? Md : y === 3 ? Md : f === "up" || y < 3 ? Ml : M));
    for (const sl of ["rightSleeve", "leftSleeve"]) all(sl, (x, y, w, hh, f) => (f === "up" ? Ml : f === "down" ? null : y < 3 ? (y === 2 ? Md : Ml) : null));
  }

  // 5. 下の服
  const bot = top === "dress" ? "skirt" : top === "armor" ? "armor" : o.bottom;
  const BCc = top === "dress" ? T1 : BC, BCd = shade(BCc, -0.25);
  const legs = (fn) => { for (const lg of ["rightLeg", "leftLeg"]) all(lg, (x, y, w, hh, f) => fn(x, y, w, hh, f, lg)); };
  if (top !== "dress") { for (const f of SIDES) face("body", f, (x, y) => (y >= 10 ? (y === 10 && (bot === "jeans" || bot === "long") ? shade(BCc, -0.45) : BCc) : null)); }
  if (bot === "jeans") put("body", "north", 3, 10, [230, 190, 60, 255]), put("body", "north", 4, 10, [230, 190, 60, 255]);
  if (bot === "long" || bot === "jeans") legs((x, y, w, hh, f) => (f === "up" ? BCc : f === "down" ? null : y < 10 ? (bot === "jeans" && f === "north" && x === (w >> 1) ? lighter(BCc, 0.1) : bot === "jeans" && (x + y) % 4 === 0 ? shade(BCc, -0.08) : BCc) : null));
  else if (bot === "shorts") legs((x, y, w, hh, f) => (f === "up" ? BCc : f === "down" ? null : y < 5 ? (y === 4 ? BCd : BCc) : null));
  else if (bot === "skirt") {
    legs((x, y, w, hh, f) => (f === "up" ? BCc : f === "down" ? null : y < 5 ? BCc : null));
    for (const pl of ["rightPants", "leftPants"]) all(pl, (x, y, w, hh, f) => (f === "down" || f === "up" ? null : y < 6 ? (y === 5 ? BCd : y === 0 ? lighter(BCc, 0.1) : BCc) : null));
  } else if (bot === "armor") {
    const M = T1, Md = shade(M, -0.3);
    legs((x, y, w, hh, f) => (f === "down" ? Md : y < 10 ? (y === 0 || y === 5 ? Md : M) : null));
    for (const f of SIDES) face("body", f, (x, y) => (y >= 10 ? Md : null));
  }

  // 6. くつ
  if (o.shoes !== "none") {
    const SHd = shade(SH, -0.3);
    legs((x, y, w, hh, f) => {
      if (f === "down") return o.shoes === "sneakers" ? WHITE : SHd;
      if (f === "up") return null;
      if (o.shoes === "sneakers") return y === 11 ? WHITE : y === 10 ? SH : null;
      return y >= 8 ? (y === 8 ? lighter(SH, 0.15) : y === 11 ? SHd : SH) : null;
    });
  } else legs((x, y, w, hh, f) => (f === "down" ? shade(S, -0.15) : null));

  // 7. アクセサリー（外側のレイヤー）
  const acc = o.acc, ACd = shade(AC, -0.3);
  const hn = (x, y, c) => put("hat", "north", x, y, c);
  if (acc === "glasses" || acc === "sunglasses") {
    const F = acc === "glasses" ? AC : [25, 25, 30, 255], L = [27, 27, 43, 255];
    for (const x0 of [1, 5]) { hn(x0, 3, F); hn(x0 + 1, 3, F); hn(x0, 5, F); hn(x0 + 1, 5, F); if (acc === "sunglasses") { hn(x0, 4, L); hn(x0 + 1, 4, x0 === 1 ? [120, 120, 150, 255] : L); } }
    hn(0, 4, F); hn(3, 4, F); hn(4, 4, F); hn(7, 4, F);
    for (const f of ["east", "west"]) face("hat", f, (x, y, w) => (y === 4 && back(f, x, w) < 0.5 ? F : null));
  } else if (acc === "headphones") {
    face("hat", "up", (x, y) => (y === 3 || y === 4 ? AC : null));
    for (const f of ["east", "west"]) face("hat", f, (x, y) => (y >= 0 && y <= 2 && x >= 3 && x <= 4 ? AC : y >= 3 && y <= 6 && x >= 2 && x <= 5 ? (x >= 3 && x <= 4 && y >= 4 && y <= 5 ? ACd : AC) : null));
  } else if (acc === "cap") {
    face("hat", "up", () => AC.slice());
    for (const f of SIDES) face("hat", f, (x, y) => (y === 0 ? AC : y === 1 ? (f === "north" ? ACd : AC) : null));
    hn(3, 0, WHITE); hn(4, 0, WHITE);
  } else if (acc === "crown") {
    const G = [245, 197, 24, 255], Gd = [190, 140, 10, 255];
    for (const f of SIDES) face("hat", f, (x, y) => (y === 0 ? (x % 2 === 0 ? G : null) : y === 1 ? (f === "north" && (x === 3 || x === 4) ? [220, 40, 60, 255] : Gd) : null));
  } else if (acc === "mask") {
    face("hat", "north", (x, y) => (y >= 5 ? (y === 5 ? shade(AC, 0.1) : AC) : null));
    for (const f of ["east", "west"]) face("hat", f, (x, y, w) => (y === 5 && back(f, x, w) < 0.6 ? AC : null));
  } else if (acc === "scarf") {
    for (const f of SIDES) face("jacket", f, (x, y) => (y < 2 ? (x % 3 === 0 ? ACd : AC) : null));
    for (let y = 2; y < 6; y++) { put("jacket", "north", 5, y, y % 2 ? ACd : AC); put("jacket", "north", 6, y, AC); }
  } else if (acc === "horns") {
    const W2 = [235, 225, 200, 255];
    face("hat", "up", (x, y) => ((x === 1 || x === 2 || x === 5 || x === 6) && y >= 4 && y <= 5 ? (y === 4 ? W2 : shade(W2, -0.2)) : null));
    hn(1, 0, W2); hn(6, 0, W2);
  }

  // 8. 陰影・ざらざら
  if (o.shading) {
    for (const part of ["head", "body", "rightArm", "leftArm", "rightLeg", "leftLeg"]) {
      for (const f of FACES) {
        const r = R[part][f];
        for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
          const c = getPx(t, r.u + x, r.v + y); if (!c || !c[3]) continue;
          let k = 0;
          if (f === "down") k = -0.14;
          else if (f !== "up") k = part === "head" ? (y === r.h - 1 ? -0.08 : 0) : 0.05 - (y / Math.max(1, r.h - 1)) * 0.15;
          if ((part === "rightArm" && f === "west") || (part === "leftArm" && f === "east")) k -= 0.07;
          if (k) setPx(t, r.u + x, r.v + y, shade(c, k));
        }
      }
    }
  }
  if (o.noise) {
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
      const c = getPx(t, x, y); if (!c || !c[3]) continue;
      const f = 1 + (rnd() - 0.5) * 0.08;
      setPx(t, x, y, [clamp(c[0] * f, 0, 255) | 0, clamp(c[1] * f, 0, 255) | 0, clamp(c[2] * f, 0, 255) | 0, c[3]]);
    }
  }
  texSync(t);
  return t;
}

// ---------------------------------------------------------------- 顔をかく（どんな大きさの面でも）
export const FACE_STYLES = [["normal", "ふつう"], ["anime", "アニメ"], ["cute", "かわいい"], ["animal", "どうぶつ"], ["bird", "とり"], ["slime", "スライム"], ["ghost", "おばけ"], ["angry", "おこり"]];
export function drawFace(p, region, style = "normal", eyeHex = "#2a2a2a") {
  const k = texScale(p), q = regionRect(region, 1), W = q.w, H = q.h;
  if (W < 2 || H < 2) return;
  const t = p.tex, flip = region.w < 0;
  const base = getPx(t, Math.floor((q.x + W / 2) * k), Math.floor((q.y + H / 2) * k)) || [200, 200, 200, 255];
  const put = (x, y, c) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const gx = q.x + (flip ? W - 1 - x : x);
    for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) setPx(t, gx * k + i, (q.y + y) * k + j, c);
  };
  const E = hexToRgb(eyeHex), DARK = [28, 24, 30, 255], WHITE = [245, 245, 245, 255];
  const e = Math.max(1, Math.floor(W / 4)), x0 = Math.max(0, Math.round(W * 0.125)), x1 = W - x0 - e;
  let ey = Math.round(H * 0.45), eh = 1;
  if (style === "anime" || style === "slime" || style === "ghost") eh = Math.max(2, Math.round(H / 4));
  if (style === "bird") ey = Math.round(H * 0.35);
  const my = Math.min(H - 1, ey + eh + Math.max(1, Math.round(H * 0.15)));
  const mw = Math.max(2, Math.round(W / 4)), mx = Math.floor((W - mw) / 2);
  for (const [ex, side] of [[x0, 0], [x1, 1]]) {
    for (let yy = 0; yy < eh; yy++) for (let xx = 0; xx < e; xx++) {
      let c = DARK;
      if (style === "normal") c = e >= 2 ? (xx === (side ? 0 : e - 1) ? E : WHITE) : E;
      else if (style === "anime") c = yy === 0 ? shade(E, -0.5) : (xx === (side ? 0 : e - 1) && yy === 1 ? shade(E, 0.6) : E);
      else if (style === "ghost") c = DARK;
      else if (style === "slime") c = yy === 0 && xx === 0 ? [60, 90, 50, 255] : [30, 50, 26, 255];
      else if (style === "angry") c = E;
      put(ex + xx, ey - Math.floor(eh / 2) + yy, c);
    }
    if (style === "angry") for (let xx = 0; xx < e; xx++) put(ex + xx, ey - 1 - (side ? xx : e - 1 - xx) * 0 - 1, DARK);
    if (style === "cute") { const P = mixRgb(base, [255, 110, 140, 255], 0.5); put(ex - (side ? -1 : 1) + (side ? e - 1 : 0), ey + 1, P); }
  }
  const M = shade(base, -0.42);
  if (style === "normal" || style === "angry") for (let x = 0; x < mw; x++) put(mx + x, my, M);
  else if (style === "anime" || style === "cute") { put(mx, my, M); put(mx + mw - 1, my, M); if (mw > 2) for (let x = 1; x < mw - 1; x++) put(mx + x, my + 1 < H ? my : my, M); }
  else if (style === "animal") { put(mx, my, DARK); put(mx + mw - 1, my, DARK); for (let x = 0; x < mw; x++) put(mx + x, my - 1, shade(base, -0.2)); }
  else if (style === "bird") { /* くちばしは別パーツ */ }
  else if (style === "slime") put(mx + Math.floor(mw / 2) - (mw > 2 ? 1 : 0), my, [30, 50, 26, 255]);
  else if (style === "ghost") { for (let y = 0; y < 2; y++) for (let x = 0; x < Math.max(2, mw - 1); x++) put(Math.floor((W - Math.max(2, mw - 1)) / 2) + x, my + y, DARK); }
}
