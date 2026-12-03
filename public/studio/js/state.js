// =====================================================================
//  BE スタジオ … みんなで使う状態（いまのプロジェクト・えらんでいるもの・元に戻す・自動保存）
//  制作: MaYo (mayo01297)  二次配布禁止
// =====================================================================
import { serialize, deserialize, makeTexture, texSync, findCube, boneById } from "./model.js";
import { Painter } from "./paint.js";

export const S = {
  p: null, mode: "paint",
  sel: { bone: null, cube: null },
  painter: new Painter(),
  layer: "auto",                       // スキン: auto / base / outer
  skinVis: { head: true, body: true, rightArm: true, leftArm: true, rightLeg: true, leftLeg: true, base: true, outer: true },
  pose: "stand",                       // スキンのポーズ
  gizmoMode: "move", snap: 1,
  anim: { id: null, time: 0, playing: false, speed: 1, key: null },
  recent: [],
};

// app.js が中身を入れる（パネル・ダイアログから呼ぶ機能）
export const A = {};

// ---- かんたんなイベント ----
const L = {};
export function on(ev, fn) { (L[ev] ||= []).push(fn); }
export function emit(ev, ...a) { (L[ev] || []).forEach((f) => { try { f(...a); } catch (e) { console.error(e); } }); }
// model … 形が変わった ／ texture … 絵が変わった ／ select … えらぶものが変わった ／ anim … アニメ ／ project … 別のプロジェクト ／ ui … パネルを作り直す
export function changed(...kinds) { for (const k of kinds) emit(k); emit("dirty"); }

export function selCube() { const f = S.p && S.sel.cube && findCube(S.p, S.sel.cube); return f || null; }
export function selBone() { return (S.p && S.sel.bone && boneById(S.p, S.sel.bone)) || null; }
export function select(bone, cube) { S.sel = { bone: bone ? bone.id : null, cube: cube ? cube.id : null }; emit("select"); }
export function curAnim() { return (S.p && S.p.anims.find((a) => a.id === S.anim.id)) || null; }

// ---------------------------------------------------------------- 元に戻す・やり直す
const undoStack = [], redoStack = [], MAX = 80;
let lastKey = null, lastTime = 0;
function snapshot() {
  const p = S.p, { tex, ...rest } = p;
  return { json: JSON.stringify({ bones: p.bones, anims: p.anims, geomW: p.geomW, geomH: p.geomH, slim: p.slim, autoUV: p.autoUV, name: p.name, ident: p.ident, ns: p.ns, settings: p.settings }), w: tex.w, h: tex.h, data: new Uint8ClampedArray(tex.img.data), sel: { ...S.sel } };
}
function restore(s) {
  const p = S.p, o = JSON.parse(s.json);
  Object.assign(p, o);
  if (p.tex.w !== s.w || p.tex.h !== s.h) p.tex = makeTexture(s.w, s.h);
  p.tex.img.data.set(s.data); texSync(p.tex);
  S.sel = { ...s.sel };
  if (!p.anims.find((a) => a.id === S.anim.id)) S.anim.id = p.anims[0] ? p.anims[0].id : null;
  S.anim.key = null;
}
// 変える前に呼ぶ。key を渡すと、同じ操作が続くあいだは 1 回にまとめる（スライダーなど）
export function pushUndo(key) {
  if (!S.p) return;
  const now = Date.now();
  if (key && key === lastKey && now - lastTime < 900) { lastTime = now; return; }
  lastKey = key || null; lastTime = now;
  undoStack.push(snapshot()); if (undoStack.length > MAX) undoStack.shift();
  redoStack.length = 0;
  emit("history");
}
export function undo() { if (!undoStack.length) return false; redoStack.push(snapshot()); restore(undoStack.pop()); lastKey = null; emit("restore"); emit("history"); emit("dirty"); return true; }
export function redo() { if (!redoStack.length) return false; undoStack.push(snapshot()); restore(redoStack.pop()); lastKey = null; emit("restore"); emit("history"); emit("dirty"); return true; }
export function canUndo() { return undoStack.length > 0; }
export function canRedo() { return redoStack.length > 0; }
export function clearHistory() { undoStack.length = 0; redoStack.length = 0; lastKey = null; emit("history"); }

// ---------------------------------------------------------------- 自動保存（このブラウザの中だけ）
const IDX = "bestudio.index", KEY = (id) => "bestudio.p." + id, LAST = "bestudio.last";
const ls = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }, del(k) { try { localStorage.removeItem(k); } catch (e) { /* */ } } };
export function listProjects() { try { return JSON.parse(ls.get(IDX) || "[]"); } catch (e) { return []; } }
export function saveProject(p, thumb) {
  p.updated = Date.now();
  const ok = ls.set(KEY(p.pid), JSON.stringify(serialize(p)));
  if (!ok) return false;
  const list = listProjects().filter((x) => x.pid !== p.pid);
  const old = listProjects().find((x) => x.pid === p.pid);
  list.unshift({ pid: p.pid, name: p.name, kind: p.kind, updated: p.updated, thumb: thumb || (old && old.thumb) || "" });
  ls.set(IDX, JSON.stringify(list.slice(0, 40)));
  ls.set(LAST, p.pid);
  return true;
}
export async function loadProject(pid) { const s = ls.get(KEY(pid)); if (!s) return null; try { return await deserialize(JSON.parse(s)); } catch (e) { return null; } }
export function deleteProject(pid) { ls.del(KEY(pid)); ls.set(IDX, JSON.stringify(listProjects().filter((x) => x.pid !== pid))); if (ls.get(LAST) === pid) ls.del(LAST); }
export function lastProjectId() { return ls.get(LAST); }
export function prefGet(k, d) { try { const v = ls.get("bestudio.pref." + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }
export function prefSet(k, v) { ls.set("bestudio.pref." + k, JSON.stringify(v)); }
