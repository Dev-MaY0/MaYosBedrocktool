// =====================================================================
//  ダウンロード配布（download.m-ayosaba.com）
//   - 管理者が /setup/ で、サムネ・ファイル・説明を入れて投稿する → download.m-ayosaba.com に出る
//   - 保存場所: 設定の部屋（Durable Object "__config__"。作品・お知らせと同じ）
//       "dl:item:<ID>"            … 文字の情報（名前・説明・ファイルの名前と大きさ・ダウンロード数）
//       "dl:img:<ID>"             … サムネ（WebP / JPEG / PNG。600KB まで）
//       "dl:up:<ID>"              … アップロード中のファイルの情報
//       "dl:chunk:<ID>:<U>:<番号>" … ファイルの中身（1MB ずつに分けて保存。U はアップロードごとの印）
//  制作: MaYo (mayo01297)  二次配布禁止
// =====================================================================
import { parseImage } from "./works.js";

export const DL_CATS = ["addon", "map", "texture", "skin", "tool", "other"];
export const DL_MAX = 100;
export const DL_CHUNK = 1024 * 1024;              // 1 つの部品の大きさ（Durable Object の 1 つの値は 2MB まで）
export const DL_FILE_MAX = 90 * 1024 * 1024;      // ファイルの大きさの上限（Workers は 1 回の送信が 100MB まで）
const LIMITS = { title: 60, summary: 120, body: 3000, version: 30, mc: 30, name: 120 };
const ITEM = "dl:item:", IMG = "dl:img:", UP = "dl:up:", CHUNK = "dl:chunk:";
const ID_RE = /^[a-z0-9]{10}$/, U_RE = /^[a-z0-9]{8}$/;
const EXT_RE = /\.(mcaddon|mcpack|mcworld|mctemplate|zip|7z|png|jpe?g|webp|pdf|txt)$/i;
const MIME = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", pdf: "application/pdf", txt: "text/plain; charset=utf-8", zip: "application/zip" };

function rid(n) {
  const abc = "abcdefghijkmnopqrstuvwxyz23456789";
  let s = "";
  for (const x of crypto.getRandomValues(new Uint8Array(n))) s += abc[x % abc.length];
  return s;
}
function cleanText(v, max, multiline) {
  let s = String(v == null ? "" : v).replace(/\r\n?/g, "\n");
  s = multiline ? s.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "") : s.replace(/[\u0000-\u001f\u007f]/g, " ");
  s = s.replace(/[‪-‮⁦-⁩]/g, "");
  if (multiline) s = s.replace(/\n{4,}/g, "\n\n\n");
  s = s.trim();
  return [...s].length > max ? null : s;
}
/** ファイルの名前（フォルダの区切りや変な文字は消す）。だめなら null */
export function cleanFileName(v) {
  const s = String(v || "").split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f"<>|:*?‪-‮⁦-⁩]/g, "").trim();
  if (!s || [...s].length > LIMITS.name || !EXT_RE.test(s) || /^\./.test(s)) return null;
  return s;
}
export const mimeOf = (name) => MIME[(String(name).split(".").pop() || "").toLowerCase()] || "application/octet-stream";

/** 管理者が送ってきた内容 → 保存する形。だめなら { error } */
export function cleanDownload(input, prev, now = Date.now()) {
  const x = input && typeof input === "object" ? input : {};
  const cat = DL_CATS.includes(x.cat) ? x.cat : null;
  if (!cat) return { error: "種類をえらんでください。" };
  const title = cleanText(x.title, LIMITS.title, false);
  if (title === null) return { error: `名前は ${LIMITS.title} 文字までです。` };
  if (!title) return { error: "名前を入れてください。" };
  const summary = cleanText(x.summary, LIMITS.summary, false);
  if (summary === null) return { error: `ひとことは ${LIMITS.summary} 文字までです。` };
  const body = cleanText(x.body, LIMITS.body, true);
  if (body === null) return { error: `説明は ${LIMITS.body} 文字までです。` };
  const version = cleanText(x.version, LIMITS.version, false);
  if (version === null) return { error: `バージョンは ${LIMITS.version} 文字までです。` };
  const mc = cleanText(x.mc, LIMITS.mc, false);
  if (mc === null) return { error: `対応バージョンは ${LIMITS.mc} 文字までです。` };
  const item = {
    id: prev ? prev.id : rid(10), cat, title, summary, body, version, mc,
    pinned: !!x.pinned,
    published: x.published === undefined ? (prev ? prev.published : true) : !!x.published,
    img: prev ? prev.img || null : null,      // サムネは別に保存（{ v, type }）
    file: prev ? prev.file || null : null,    // ファイルは部品に分けて保存（{ u, n, name, size, type, v }）
    dl: prev ? prev.dl || 0 : 0,
    at: prev ? prev.at : now,
    edited: prev ? now : null,
  };
  if (prev && x.bump) { item.at = now; item.edited = null; }
  return { item };
}

const imgUrl = (d) => (d.img ? `/api/downloads/img/${d.id}?v=${d.img.v}` : "");
const fileUrl = (d) => (d.file ? `/api/downloads/file/${d.id}/${encodeURIComponent(d.file.name)}` : "");
export async function loadDownloads(storage) {
  const m = await storage.list({ prefix: ITEM });
  return [...m.values()].filter((v) => v && ID_RE.test(v.id)).sort((a, b) => (b.pinned - a.pinned) || (b.at - a.at));
}
/** 公開用（下書き・ファイルのないものを除く） */
export function publicDownloads(list) {
  return list.filter((d) => d.published && d.file).map((d) => ({
    id: d.id, cat: d.cat, title: d.title, summary: d.summary, body: d.body, version: d.version, mc: d.mc, pinned: !!d.pinned,
    img: imgUrl(d), file: { name: d.file.name, size: d.file.size, url: fileUrl(d) }, dl: d.dl || 0, at: d.at, edited: d.edited || null,
  }));
}
export async function loadDownloadImage(storage, id) {
  if (!ID_RE.test(String(id || ""))) return null;
  const v = await storage.get(IMG + id);
  return v && v.type && v.data ? v : null;
}
const chunkKey = (id, u, i) => `${CHUNK}${id}:${u}:${i}`;
async function dropChunks(storage, id, u) {
  const keys = [...(await storage.list({ prefix: u ? `${CHUNK}${id}:${u}:` : `${CHUNK}${id}:` })).keys()];
  for (let i = 0; i < keys.length; i += 128) await storage.delete(keys.slice(i, i + 128));
}

/**
 * ファイルの部品を 1 つ受け取る（/setup/ から 1MB ずつ送られてくる）
 *   正しいアップロード（u）・番号・大きさのときだけ保存する
 */
export async function putChunk(storage, id, u, i, bytes) {
  if (!ID_RE.test(String(id || "")) || !U_RE.test(String(u || ""))) return { ok: false, error: "アップロードが見つかりません。" };
  const up = await storage.get(UP + id);
  if (!up || up.u !== u) return { ok: false, error: "アップロードが見つかりません（もう一度ためしてください）。" };
  i = Number(i);
  if (!Number.isInteger(i) || i < 0 || i >= up.n) return { ok: false, error: "部品の番号がちがいます。" };
  const want = i < up.n - 1 ? DL_CHUNK : up.size - DL_CHUNK * (up.n - 1);
  const len = bytes ? bytes.byteLength : 0;
  if (len !== want) return { ok: false, error: `部品の大きさがちがいます（${len} / ${want}）。` };
  await storage.put(chunkKey(id, u, i), bytes);
  return { ok: true };
}

/** ダウンロード（数を 1 つ増やして、部品を順番に流す）。なければ null */
export async function openFile(storage, id) {
  if (!ID_RE.test(String(id || ""))) return null;
  const d = await storage.get(ITEM + id);
  if (!d || !d.published || !d.file) return null;
  d.dl = (d.dl || 0) + 1;
  await storage.put(ITEM + id, d);
  const f = d.file;
  let i = 0;
  const stream = new ReadableStream({
    async pull(ctrl) {
      if (i >= f.n) { ctrl.close(); return; }
      const v = await storage.get(chunkKey(id, f.u, i++));
      if (!v) { ctrl.error(new Error("ファイルの部品がありません")); return; }
      ctrl.enqueue(new Uint8Array(v));
    },
  });
  return { file: f, stream };
}

/**
 * 管理者の操作（Durable Object の中で動かす）
 *   list ・ save {item, image?, removeImage?} ・ delete {id} ・ publish {id,on} ・ pin {id,on}
 *   fileStart {id, name, size} → { u, chunk, n } ・ fileDone {id, u} ・ fileRemove {id}
 */
export async function downloadsOp(storage, body, now = Date.now()) {
  const b = body && typeof body === "object" ? body : {};
  const done = async (extra) => ({ ok: true, items: (await loadDownloads(storage)).map((d) => ({ ...d, imgUrl: imgUrl(d), fileUrl: fileUrl(d) })), ...extra });
  const getItem = async (id) => (ID_RE.test(String(id || "")) ? storage.get(ITEM + id) : null);
  switch (b.action) {
    case "list": return done();
    case "save": {
      const raw = b.item && typeof b.item === "object" ? b.item : {};
      let prev = null;
      if (raw.id !== undefined && raw.id !== null && raw.id !== "") {
        prev = await getItem(raw.id);
        if (!prev) return { ok: false, error: "見つかりません（ほかの画面で消されたかもしれません）。" };
      }
      if (!prev && (await storage.list({ prefix: ITEM })).size >= DL_MAX) return { ok: false, error: `${DL_MAX} 個までです。古いものを消してください。` };
      const r = cleanDownload(raw, prev, now);
      if (r.error) return { ok: false, error: r.error };
      const item = r.item;
      if (b.image) {
        const img = parseImage(b.image);
        if (img.error) return { ok: false, error: img.error };
        await storage.put(IMG + item.id, { type: img.type, data: img.bytes.buffer });
        item.img = { v: now, type: img.type };
      } else if (b.removeImage) { await storage.delete(IMG + item.id); item.img = null; }
      await storage.put(ITEM + item.id, item);
      return done({ saved: item.id, created: !prev });
    }
    case "delete": {
      if (!ID_RE.test(String(b.id || ""))) return { ok: false, error: "見つかりません。" };
      await dropChunks(storage, b.id);
      await storage.delete([ITEM + b.id, IMG + b.id, UP + b.id]);
      return done();
    }
    case "publish": case "pin": {
      const cur = await getItem(b.id);
      if (!cur) return { ok: false, error: "見つかりません。" };
      if (b.action === "publish") cur.published = !!b.on; else cur.pinned = !!b.on;
      await storage.put(ITEM + cur.id, cur);
      return done();
    }
    case "fileStart": {
      const cur = await getItem(b.id);
      if (!cur) return { ok: false, error: "先に保存してください。" };
      const name = cleanFileName(b.name);
      if (!name) return { ok: false, error: "ファイルは .mcaddon・.mcpack・.mcworld・.mctemplate・.zip・.7z・画像・.pdf・.txt にしてください（名前は 120 文字まで）。" };
      const size = Number(b.size);
      if (!Number.isInteger(size) || size <= 0) return { ok: false, error: "空のファイルは送れません。" };
      if (size > DL_FILE_MAX) return { ok: false, error: `ファイルが大きすぎます（${Math.round(DL_FILE_MAX / 1048576)}MB まで）。` };
      const old = await storage.get(UP + cur.id);
      if (old && old.u && (!cur.file || cur.file.u !== old.u)) await dropChunks(storage, cur.id, old.u);   // とちゅうでやめたアップロードを片づける
      const up = { u: rid(8), name, size, n: Math.ceil(size / DL_CHUNK), at: now };
      await storage.put(UP + cur.id, up);
      return { ok: true, u: up.u, chunk: DL_CHUNK, n: up.n };
    }
    case "fileDone": {
      const cur = await getItem(b.id);
      const up = cur && (await storage.get(UP + cur.id));
      if (!cur || !up || up.u !== b.u) return { ok: false, error: "アップロードが見つかりません。" };
      const got = await storage.list({ prefix: `${CHUNK}${cur.id}:${up.u}:` });
      let total = 0;
      for (const v of got.values()) total += v.byteLength;
      if (got.size !== up.n || total !== up.size) return { ok: false, error: "ファイルが全部とどいていません。もう一度ためしてください。" };
      const oldU = cur.file && cur.file.u;
      cur.file = { u: up.u, n: up.n, name: up.name, size: up.size, type: mimeOf(up.name), v: now };
      await storage.put(ITEM + cur.id, cur);
      await storage.delete(UP + cur.id);
      if (oldU && oldU !== up.u) await dropChunks(storage, cur.id, oldU);
      return done({ saved: cur.id });
    }
    case "fileRemove": {
      const cur = await getItem(b.id);
      if (!cur) return { ok: false, error: "見つかりません。" };
      await dropChunks(storage, cur.id);
      await storage.delete(UP + cur.id);
      cur.file = null;
      await storage.put(ITEM + cur.id, cur);
      return done();
    }
    default: return { ok: false, error: "その操作はできません。" };
  }
}
