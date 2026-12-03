// =====================================================================
//  BE スタジオ … マイクラ公式のテクスチャ（使う人が自分で読みこんだもの）
//  ・サイトには公式の画像を入れていません（Minecraft EULA で再配布が禁止のため）
//  ・使う人が Mojang 公式の「バニラのリソースパック」を読みこむと、このブラウザ（IndexedDB）にだけ保存して使います
//  ・統合版（textures/blocks・TGA も OK）と Java 版（assets/minecraft/textures/block）の両方を読めます
//  制作: MaYo (mayo01297)  二次配布禁止
// =====================================================================
import { unzip } from "./io.js";
import { faceRegions, regionRect, texScale, FACES } from "./model.js";

export const OFFICIAL_URL = "https://github.com/Mojang/bedrock-samples/releases";
const DBN = "bestudio-vanilla", ST = "files";
const blobs = new Map(), urls = new Map(), imgs = new Map();
let meta = null;

function openDB() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DBN, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(ST);
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
function tx(db, mode, fn) { return new Promise((res, rej) => { const t = db.transaction(ST, mode), s = t.objectStore(ST); const out = fn(s); t.oncomplete = () => res(out); t.onerror = () => rej(t.error); }); }

export async function init() {
  try {
    const db = await openDB();
    await tx(db, "readonly", (s) => {
      const c = s.openCursor();
      c.onsuccess = () => { const cur = c.result; if (!cur) return; if (cur.key === "meta") meta = cur.value; else blobs.set(cur.key, cur.value); cur.continue(); };
    });
  } catch (e) { meta = null; }
  if (meta) await preload([...Object.keys(ALIAS).map((a) => "block:" + a), "skin:steve", "skin:alex"]);
  return meta;
}
export const info = () => meta;
export const has = () => !!meta;
export function blockNames() { return [...blobs.keys()].filter((k) => k.startsWith("block:")).map((k) => k.slice(6)).sort(); }
export function url(key) { if (!blobs.has(key)) return null; if (!urls.has(key)) urls.set(key, URL.createObjectURL(blobs.get(key))); return urls.get(key); }
// 名前（統合版・Java 版のどちらの名前でも）→ 保存しているキー
export function resolve(id) {
  if (id.startsWith("skin:")) return blobs.has(id) ? id : null;
  for (const n of ALIAS[id] || [id]) if (blobs.has("block:" + n)) return "block:" + n;
  return null;
}
export function imgSync(id) { const k = resolve(id); return k ? imgs.get(k) || null : null; }
export async function img(id) {
  const k = resolve(id); if (!k) return null;
  if (imgs.has(k)) return imgs.get(k);
  const im = await new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = url(k); });
  if (im) imgs.set(k, im);
  return im;
}
export async function preload(ids) { await Promise.all(ids.map((id) => img(id.replace(/^block:/, "")).catch(() => null))); }

// ---------------------------------------------------------------- 読みこみ
const SKIN_RE = /textures\/entity\/(?:player\/(?:wide|slim)\/)?(steve|alex)\.(png|tga)$/;
const BLOCK_RE = /textures\/blocks?\/([a-z0-9_/]+)\.(png|tga)$/;
export function wanted(path) { const p = path.toLowerCase().replace(/\\/g, "/"); return SKIN_RE.test(p) || BLOCK_RE.test(p); }
export async function importFiles(files, onProgress) {
  const found = new Map(), say = (m) => onProgress && onProgress(m);
  let edition = "bedrock";
  const consider = async (path, bytes) => {
    const p = path.toLowerCase().replace(/\\/g, "/");
    if (p.includes("assets/minecraft/")) edition = "java";
    let key = null, m;
    if ((m = p.match(SKIN_RE))) key = "skin:" + m[1];
    else if ((m = p.match(BLOCK_RE))) key = "block:" + m[1];
    if (!key) return;
    const isTga = p.endsWith(".tga");
    if (found.has(key) && isTga) return;   // PNG があれば PNG を使う
    const blob = isTga ? await tgaToPng(bytes) : new Blob([bytes], { type: "image/png" });
    if (blob) found.set(key, blob);
  };
  for (const f of files) {
    if (/\.(zip|mcpack)$/i.test(f.name)) {
      say(`${f.name} をひらいています…`);
      const map = await unzip(await f.arrayBuffer(), (n) => wanted(n) || /\.(zip|mcpack)$/i.test(n));
      for (const [k, v] of map) if (!/\.(zip|mcpack)$/i.test(k)) await consider(k, v);
    } else if (wanted(f.webkitRelativePath || f.name) || /^(steve|alex)\.png$/i.test(f.name)) {
      const path = f.webkitRelativePath || f.name;
      if (/^(steve|alex)\.png$/i.test(f.name) && !wanted(path)) found.set("skin:" + f.name.toLowerCase().replace(".png", ""), f.slice(0, f.size, "image/png"));
      else await consider(path, new Uint8Array(await f.arrayBuffer()));
    }
  }
  const nBlocks = [...found.keys()].filter((k) => k.startsWith("block:")).length;
  if (!found.size) throw new Error("テクスチャが見つかりませんでした。バニラのリソースパック（textures フォルダが入っているもの）をえらんでください");
  say("保存しています…");
  const db = await openDB();
  await tx(db, "readwrite", (s) => { s.clear(); for (const [k, v] of found) s.put(v, k); s.put({ edition, blocks: nBlocks, skins: ["steve", "alex"].filter((n) => found.has("skin:" + n)), date: Date.now() }, "meta"); });
  for (const u of urls.values()) URL.revokeObjectURL(u);
  blobs.clear(); urls.clear(); imgs.clear(); meta = null;
  return init();
}
export async function clear() {
  try { const db = await openDB(); await tx(db, "readwrite", (s) => s.clear()); } catch (e) { /* */ }
  for (const u of urls.values()) URL.revokeObjectURL(u);
  blobs.clear(); urls.clear(); imgs.clear(); meta = null;
}
// TGA（統合版で使われる画像の形式）→ PNG
async function tgaToPng(b) {
  try {
    const idLen = b[0], cmap = b[1], type = b[2], w = b[12] | (b[13] << 8), h = b[14] | (b[15] << 8), bpp = b[16], desc = b[17];
    if (cmap || (type !== 2 && type !== 10 && type !== 3 && type !== 11) || !w || !h) return null;
    const px = bpp >> 3, out = new Uint8ClampedArray(w * h * 4);
    let o = 18 + idLen + (b[5] | (b[6] << 8)) * (b[7] >> 3), i = 0;
    const read = () => { const gray = type === 3 || type === 11; const c = gray ? [b[o], b[o], b[o], px === 2 ? b[o + 1] : 255] : [b[o + 2], b[o + 1], b[o], px === 4 ? b[o + 3] : 255]; o += px; return c; };
    const put = (c) => { out[i * 4] = c[0]; out[i * 4 + 1] = c[1]; out[i * 4 + 2] = c[2]; out[i * 4 + 3] = c[3]; i++; };
    if (type === 2 || type === 3) while (i < w * h) put(read());
    else while (i < w * h) { const hd = b[o++], n = (hd & 127) + 1; if (hd & 128) { const c = read(); for (let k = 0; k < n; k++) put(c); } else for (let k = 0; k < n; k++) put(read()); }
    const topDown = !!(desc & 32), cv = document.createElement("canvas"); cv.width = w; cv.height = h;
    const id = new ImageData(w, h);
    for (let y = 0; y < h; y++) { const sy = topDown ? y : h - 1 - y; id.data.set(out.subarray(sy * w * 4, (sy + 1) * w * 4), y * w * 4); }
    cv.getContext("2d").putImageData(id, 0, 0);
    return await new Promise((res) => cv.toBlob(res, "image/png"));
  } catch (e) { return null; }
}

// ---------------------------------------------------------------- 名前の対応（統合版 / Java 版）と、よく使うもの
export const ALIAS = {
  stone: ["stone"], cobblestone: ["cobblestone"], mossy_cobblestone: ["cobblestone_mossy", "mossy_cobblestone"], stone_bricks: ["stonebrick", "stone_bricks"],
  bricks: ["brick", "bricks"], dirt: ["dirt"], grass_side: ["grass_side_carried", "grass_block_side"], grass_top: ["grass_top", "grass_block_top"],
  sand: ["sand"], red_sand: ["red_sand"], gravel: ["gravel"], clay: ["clay"], sandstone: ["sandstone_normal", "sandstone"],
  planks_oak: ["planks_oak", "oak_planks"], planks_spruce: ["planks_spruce", "spruce_planks"], planks_birch: ["planks_birch", "birch_planks"], planks_jungle: ["planks_jungle", "jungle_planks"],
  planks_acacia: ["planks_acacia", "acacia_planks"], planks_dark_oak: ["planks_big_oak", "dark_oak_planks"], planks_cherry: ["cherry_planks"],
  log_oak: ["log_oak", "oak_log"], log_oak_top: ["log_oak_top", "oak_log_top"], log_birch: ["log_birch", "birch_log"], log_spruce: ["log_spruce", "spruce_log"],
  leaves_oak: ["leaves_oak_carried", "leaves_oak", "oak_leaves"], glass: ["glass"], ice: ["ice"], packed_ice: ["ice_packed", "packed_ice"], snow: ["snow"],
  iron_block: ["iron_block"], gold_block: ["gold_block"], diamond_block: ["diamond_block"], emerald_block: ["emerald_block"], lapis_block: ["lapis_block"],
  redstone_block: ["redstone_block"], coal_block: ["coal_block"], copper_block: ["copper_block"], amethyst_block: ["amethyst_block"],
  coal_ore: ["coal_ore"], iron_ore: ["iron_ore"], gold_ore: ["gold_ore"], diamond_ore: ["diamond_ore"], emerald_ore: ["emerald_ore"], redstone_ore: ["redstone_ore"],
  obsidian: ["obsidian"], bedrock: ["bedrock"], netherrack: ["netherrack"], glowstone: ["glowstone"], quartz: ["quartz_block_side"], end_stone: ["end_stone"],
  bookshelf: ["bookshelf"], crafting_table_front: ["crafting_table_front"], crafting_table_side: ["crafting_table_side"], crafting_table_top: ["crafting_table_top"],
  furnace_front: ["furnace_front_off", "furnace_front"], furnace_side: ["furnace_side"], furnace_top: ["furnace_top"], tnt_side: ["tnt_side"],
  pumpkin_face: ["pumpkin_face_off", "carved_pumpkin"], melon_side: ["melon_side"], hay_side: ["hay_block_side"], sponge: ["sponge"],
  redstone_lamp_on: ["redstone_lamp_on"], sea_lantern: ["sea_lantern"], stone_slab_top: ["stone_slab_top", "smooth_stone"], stone_slab_side: ["stone_slab_side", "smooth_stone_slab_side"],
  flower_rose: ["flower_rose", "poppy"], flower_dandelion: ["flower_dandelion", "dandelion"], wool_white: ["wool_colored_white", "white_wool"],
  wool_red: ["wool_colored_red", "red_wool"], wool_blue: ["wool_colored_blue", "blue_wool"], wool_yellow: ["wool_colored_yellow", "yellow_wool"], wool_black: ["wool_colored_black", "black_wool"],
  concrete_white: ["concrete_white", "white_concrete"], concrete_red: ["concrete_red", "red_concrete"], concrete_blue: ["concrete_blue", "blue_concrete"],
  terracotta: ["hardened_clay", "terracotta"], mushroom: ["mushroom_block_skin_red", "red_mushroom_block"], cactus: ["cactus_side"],
};
export const COMMON = [
  ["stone", "石"], ["cobblestone", "丸石"], ["mossy_cobblestone", "苔むした丸石"], ["stone_bricks", "石レンガ"], ["bricks", "レンガ"], ["dirt", "土"],
  ["grass_side", "草ブロック（横）"], ["grass_top", "草ブロック（上）"], ["sand", "砂"], ["gravel", "砂利"], ["sandstone", "砂岩"], ["clay", "粘土"],
  ["planks_oak", "オークの板材"], ["planks_spruce", "トウヒの板材"], ["planks_birch", "シラカバの板材"], ["planks_dark_oak", "ダークオークの板材"], ["planks_cherry", "サクラの板材"],
  ["log_oak", "オークの原木"], ["log_oak_top", "原木（切り口）"], ["log_birch", "シラカバの原木"], ["leaves_oak", "葉"], ["glass", "ガラス"], ["ice", "氷"], ["snow", "雪"],
  ["iron_block", "鉄ブロック"], ["gold_block", "金ブロック"], ["diamond_block", "ダイヤモンドブロック"], ["emerald_block", "エメラルドブロック"], ["copper_block", "銅ブロック"], ["amethyst_block", "アメジスト"],
  ["coal_ore", "石炭鉱石"], ["iron_ore", "鉄鉱石"], ["diamond_ore", "ダイヤモンド鉱石"], ["redstone_ore", "レッドストーン鉱石"], ["obsidian", "黒曜石"], ["bedrock", "岩盤"],
  ["netherrack", "ネザーラック"], ["glowstone", "グロウストーン"], ["quartz", "クォーツ"], ["end_stone", "エンドストーン"], ["bookshelf", "本棚"], ["crafting_table_front", "作業台"],
  ["furnace_front", "かまど"], ["tnt_side", "TNT"], ["pumpkin_face", "くり抜かれたカボチャ"], ["melon_side", "スイカ"], ["hay_side", "干し草"], ["sea_lantern", "シーランタン"],
  ["redstone_lamp_on", "レッドストーンランプ"], ["flower_rose", "ポピー"], ["flower_dandelion", "タンポポ"], ["wool_white", "白の羊毛"], ["wool_red", "赤の羊毛"], ["wool_blue", "青の羊毛"],
  ["concrete_white", "白のコンクリート"], ["concrete_red", "赤のコンクリート"], ["terracotta", "テラコッタ"], ["cactus", "サボテン"], ["mushroom", "キノコブロック"],
];
// 草・葉は、ゲームでは色をつけて表示する（画像は灰色）
export function tintFor(name) {
  const n = name.toLowerCase();
  if (/carried|cherry|azalea|mangrove_leaves_carried/.test(n)) return null;
  if (/(^|\/)(grass_top|grass_block_top|tallgrass|short_grass|tall_grass|fern|large_fern|vine|waterlily|lily_pad|double_plant_grass)/.test(n)) return [124, 189, 107];
  if (/birch.*leaves|leaves_birch/.test(n)) return [128, 167, 85];
  if (/spruce.*leaves|leaves_spruce/.test(n)) return [97, 153, 97];
  if (/leaves/.test(n)) return [119, 171, 47];
  return null;
}
export function nameOf(id) { const k = resolve(id); return k ? k.replace(/^block:/, "") : id; }

// ---------------------------------------------------------------- 面にはる（大きさに合わせて切り取り・くりかえし）
const SIDE = new Set(["north", "south", "east", "west"]);
export function paintFace(p, region, im, face, tint) {
  if (!region || !im || !region.w || !region.h) return;
  const t = p.tex, k = texScale(p), q = regionRect(region, k);
  const fw = im.width, fh = im.height > im.width && im.height % im.width === 0 ? im.width : im.height;   // 動くテクスチャは 1 コマ目
  const s = fw / 16, sw = Math.max(1, Math.round(Math.abs(region.w) * s)), sh = Math.max(1, Math.round(Math.abs(region.h) * s));
  const tmp = document.createElement("canvas"); tmp.width = sw; tmp.height = sh;
  const c = tmp.getContext("2d"); c.imageSmoothingEnabled = false;
  const offY = SIDE.has(face) && sh < fh ? fh - sh : 0;
  for (let y = -offY; y < sh; y += fh) for (let x = 0; x < sw; x += fw) c.drawImage(im, 0, 0, fw, fh, x, y, fw, fh);
  if (tint) { const d = c.getImageData(0, 0, sw, sh); for (let i = 0; i < d.data.length; i += 4) { d.data[i] = (d.data[i] * tint[0]) / 255; d.data[i + 1] = (d.data[i + 1] * tint[1]) / 255; d.data[i + 2] = (d.data[i + 2] * tint[2]) / 255; } c.putImageData(d, 0, 0); }
  const g = t.ctx; g.save(); g.imageSmoothingEnabled = false;
  g.clearRect(q.x, q.y, q.w, q.h);
  g.translate(region.w < 0 ? q.x + q.w : q.x, region.h < 0 ? q.y + q.h : q.y); g.scale(region.w < 0 ? -1 : 1, region.h < 0 ? -1 : 1);
  g.drawImage(tmp, 0, 0, sw, sh, 0, 0, q.w, q.h);
  g.restore();
  t.img = g.getImageData(0, 0, t.w, t.h); t.ver++;
}
// 自分の画像を、面にぴったり合わせてはる（大きさがちがっても全体が入る）
export function paintFaceFit(p, region, im) {
  if (!region || !im || !region.w || !region.h) return;
  const t = p.tex, q = regionRect(region, texScale(p)), g = t.ctx;
  g.save(); g.imageSmoothingEnabled = false;
  g.clearRect(q.x, q.y, q.w, q.h);
  g.translate(region.w < 0 ? q.x + q.w : q.x, region.h < 0 ? q.y + q.h : q.y); g.scale(region.w < 0 ? -1 : 1, region.h < 0 ? -1 : 1);
  g.drawImage(im, 0, 0, im.naturalWidth || im.width, im.naturalHeight || im.height, 0, 0, q.w, q.h);
  g.restore();
  t.img = g.getImageData(0, 0, t.w, t.h); t.ver++;
}
// stamp（{img, tint, fit}）を面にはる … 自分の画像は「ぴったり」か「くりかえす」をえらべる
export function stampFace(p, region, face, st) { if (st.fit) paintFaceFit(p, region, st.img); else paintFace(p, region, st.img, face, st.tint); }

// spec … "stone" か {north: "...", up: "...", ...}（* はほかの面すべて）
export function paintCube(p, cube, spec) {
  const R = faceRegions(cube); let any = false;
  for (const f of FACES) {
    const id = typeof spec === "string" ? spec : spec[f] || spec["*"];
    const im = id && imgSync(id); if (!im || !R[f]) continue;
    paintFace(p, R[f], im, f, tintFor(nameOf(id))); any = true;
  }
  return any;
}
