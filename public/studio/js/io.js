// =====================================================================
//  BE スタジオ … 書き出し・読みこみ（geo.json / animation.json / bbmodel / OBJ / glTF / mcpack / mcaddon）
//  制作: MaYo (mayo01297)  二次配布禁止
// =====================================================================
import { FACES, faceRegions, boxRegions, orderedBones, boneById, visibleBounds, computeBounds, cubeBox, cubeLocal, boneMatrices, cubeWorld, faceBasis, newProject, newBone, newCube, makeTexture, texFromSource, getPx } from "./model.js";
import { bakeKeys, CH, CH_BE, evalAnim, TRIGGER_MOLANG, newAnim, trackOf } from "./anim.js";
import { uuid, r4, canvasToBytes, sanitizeId, loadImage, bytesToDataURL, b64, jsonStr, rgbToHex, readFile } from "./util.js";
import { M4, V3, quatEulerZYX } from "./math3d.js";
import { avgColor } from "./texgen.js";

const enc = new TextEncoder(), dec = new TextDecoder();
const D2R = Math.PI / 180;

// ---------------------------------------------------------------- ZIP
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(d) { let c = 0xffffffff; for (let i = 0; i < d.length; i++) c = CRC[(c ^ d[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
export function zip(files) {
  const parts = [], central = []; let off = 0;
  const now = new Date(), time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1), date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const f of files) {
    const name = enc.encode(f.name), data = typeof f.data === "string" ? enc.encode(f.data) : f.data, crc = crc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
    lh.setUint16(10, time, true); lh.setUint16(12, date, true); lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true);
    lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
    parts.push(lh, name, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
    ch.setUint16(12, time, true); ch.setUint16(14, date, true); ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true);
    ch.setUint16(28, name.length, true); ch.setUint32(42, off, true);
    central.push(ch, name);
    off += 30 + name.length + data.length;
  }
  const cdSize = central.reduce((s, x) => s + x.byteLength, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cdSize, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...central, e], { type: "application/zip" });
}
// filter(name) … true のファイルだけ広げる（大きなパックで、いらないファイルをとばす）
export async function unzip(buf, filter) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf), out = new Map();
  let eo = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65600); i--) if (dv.getUint32(i, true) === 0x06054b50) { eo = i; break; }
  if (eo < 0) throw new Error("ZIP（mcpack）として読めませんでした");
  const n = dv.getUint16(eo + 10, true); let off = dv.getUint32(eo + 16, true);
  for (let i = 0; i < n; i++) {
    if (dv.getUint32(off, true) !== 0x02014b50) break;
    const method = dv.getUint16(off + 10, true), csize = dv.getUint32(off + 20, true), nl = dv.getUint16(off + 28, true), el = dv.getUint16(off + 30, true), cl = dv.getUint16(off + 32, true), lho = dv.getUint32(off + 42, true);
    const name = dec.decode(u8.subarray(off + 46, off + 46 + nl));
    off += 46 + nl + el + cl;
    if (name.endsWith("/") || (filter && !filter(name))) continue;
    const start = lho + 30 + dv.getUint16(lho + 26, true) + dv.getUint16(lho + 28, true), data = u8.subarray(start, start + csize);
    try {
      if (method === 0) out.set(name, data.slice());
      else if (method === 8) out.set(name, new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer()));
    } catch (e) { /* 読めないファイルはとばす */ }
  }
  // 中にさらに mcpack / zip があれば広げる（mcaddon）
  for (const [name, data] of [...out]) {
    if (/\.(mcpack|zip)$/i.test(name)) { try { const inner = await unzip(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), filter); for (const [k, v] of inner) out.set(name.replace(/\.(mcpack|zip)$/i, "") + "/" + k, v); } catch (e) { /* とばす */ } }
  }
  return out;
}
export function parseJSONLoose(text) {
  try { return JSON.parse(text); } catch (e) {
    return JSON.parse(text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'\\])\/\/.*$/gm, "$1").replace(/,\s*([}\]])/g, "$1"));
  }
}

// ---------------------------------------------------------------- geo.json
export const geoId = (p) => `geometry.${p.ns}.${p.ident}`;
export const animName = (p, a) => `animation.${p.ns}.${p.ident}.${sanitizeId(a.name, "anim")}`;
const v3 = (a) => a.map(r4);
const nz = (a) => a && (a[0] || a[1] || a[2]);
export function geoJSON(p, fmt = "1.12.0", identifier) {
  const vb = visibleBounds(p);
  const bones = orderedBones(p).map((b) => {
    const o = { name: b.name };
    const par = b.parent && boneById(p, b.parent);
    if (par) o.parent = par.name;
    o.pivot = v3(b.pivot);
    if (nz(b.rotation)) o.rotation = v3(b.rotation);
    const cubes = b.cubes.map((c) => {
      const q = { origin: v3(c.origin), size: v3(c.size) };
      if (c.inflate) q.inflate = r4(c.inflate);
      if (nz(c.rotation)) { q.pivot = v3(c.pivot || [c.origin[0] + c.size[0] / 2, c.origin[1] + c.size[1] / 2, c.origin[2] + c.size[2] / 2]); q.rotation = v3(c.rotation); }
      if (c.faces) {
        q.uv = {};
        for (const f of FACES) {
          const r = c.faces[f]; if (!r) continue;
          if (f === "up") q.uv[f] = { uv: [r4(r.u + r.w), r4(r.v + r.h)], uv_size: [r4(-r.w), r4(-r.h)] };
          else if (f === "down") q.uv[f] = { uv: [r4(r.u + r.w), r4(r.v)], uv_size: [r4(-r.w), r4(r.h)] };
          else q.uv[f] = { uv: [r4(r.u), r4(r.v)], uv_size: [r4(r.w), r4(r.h)] };
        }
      } else { q.uv = [r4(c.uv[0]), r4(c.uv[1])]; if (c.mirror) q.mirror = true; }
      return q;
    });
    if (cubes.length) o.cubes = cubes;
    return o;
  });
  return { format_version: fmt, "minecraft:geometry": [{ description: { identifier: identifier || geoId(p), texture_width: p.geomW, texture_height: p.geomH, visible_bounds_width: vb.w, visible_bounds_height: vb.h, visible_bounds_offset: vb.off }, bones }] };
}
export function readGeos(json) {
  const out = [];
  if (Array.isArray(json["minecraft:geometry"])) for (const g of json["minecraft:geometry"]) out.push({ id: g.description?.identifier || "geometry.model", tw: g.description?.texture_width, th: g.description?.texture_height, bones: g.bones || [] });
  for (const k in json) if (k.startsWith("geometry.")) { const g = json[k]; out.push({ id: k.split(":")[0], tw: g.texturewidth, th: g.textureheight, bones: g.bones || [] }); }
  return out;
}
export function projectFromGeo(g, kind = "entity") {
  const short = String(g.id).replace(/^geometry\./, "").split(".").pop();
  const p = newProject(kind, short);
  p.autoUV = false; p.geomW = g.tw || 64; p.geomH = g.th || 64; p.tex = makeTexture(p.geomW, p.geomH); p.ident = sanitizeId(short);
  const byName = new Map(), parents = [];
  for (const bj of g.bones) {
    const b = newBone({ name: bj.name || "bone", pivot: bj.pivot || [0, 0, 0], rotation: bj.rotation || [0, 0, 0], mirror: bj.mirror });
    for (const cj of bj.cubes || []) {
      const c = newCube({ origin: cj.origin || [0, 0, 0], size: cj.size || [1, 1, 1], inflate: cj.inflate || 0, mirror: cj.mirror ?? bj.mirror ?? false });
      if (nz(cj.rotation)) { c.rotation = [...cj.rotation]; c.pivot = cj.pivot ? [...cj.pivot] : null; }
      if (Array.isArray(cj.uv) || cj.uv == null) c.uv = cj.uv ? [cj.uv[0], cj.uv[1]] : [0, 0];
      else {
        c.faces = {};
        for (const f of FACES) {
          const fu = cj.uv[f]; if (!fu) { c.faces[f] = null; continue; }
          const [U, V] = fu.uv || [0, 0], [W, H] = fu.uv_size || [0, 0];
          c.faces[f] = f === "up" ? { u: U + W, v: V + H, w: -W, h: -H } : f === "down" ? { u: U + W, v: V, w: -W, h: H } : { u: U, v: V, w: W, h: H };
        }
      }
      b.cubes.push(c);
    }
    byName.set(b.name, b); p.bones.push(b); parents.push(bj.parent);
  }
  p.bones.forEach((b, i) => { const pn = parents[i]; if (pn && byName.has(pn) && byName.get(pn) !== b) b.parent = byName.get(pn).id; });
  return p;
}

// ---------------------------------------------------------------- animation.json
const tkey = (t) => (Number.isInteger(r4(t)) ? r4(t).toFixed(1) : String(r4(t)));
const vexp = (v) => v.map((x) => (typeof x === "number" ? r4(x) : String(x)));
function exportChannel(keys) {
  const ks = bakeKeys(keys);
  if (ks.length === 1 && ks[0].t === 0) return vexp(ks[0].v);
  const o = {};
  ks.forEach((k, i) => {
    const prev = ks[i - 1], v = vexp(k.v), pre = prev && prev.i === "step" ? vexp(prev.v) : null;
    if (k.i === "smooth" || pre) { const e = {}; if (pre) e.pre = pre; e.post = v; if (k.i === "smooth") e.lerp_mode = "catmullrom"; o[tkey(k.t)] = e; }
    else o[tkey(k.t)] = v;
  });
  return o;
}
export function animJSON(p) {
  const out = { format_version: "1.8.0", animations: {} };
  for (const a of p.anims) {
    const o = {};
    if (a.loop === "loop") o.loop = true; else if (a.loop === "hold") o.loop = "hold_on_last_frame";
    o.animation_length = r4(a.length);
    o.bones = {};
    for (const bid in a.tracks) {
      const bone = boneById(p, bid); if (!bone) continue;
      const tr = a.tracks[bid], bo = {};
      for (const ch of CH) if (tr[ch].length) bo[CH_BE[ch]] = exportChannel(tr[ch]);
      if (Object.keys(bo).length) o.bones[bone.name] = bo;
    }
    out.animations[animName(p, a)] = o;
  }
  return out;
}
const num = (x) => { if (typeof x === "number") return x; const s = String(x).trim(), n = Number(s); return s !== "" && !isNaN(n) ? n : s; };
function parseChannel(v) {
  const vec = (x) => (Array.isArray(x) ? [0, 1, 2].map((i) => num(x[i] ?? 0)) : [num(x), num(x), num(x)]);
  if (v == null) return [];
  if (Array.isArray(v) || typeof v !== "object") return [{ t: 0, v: vec(v), i: "linear" }];
  const keys = [];
  for (const ts in v) {
    const kv = v[ts], t = parseFloat(ts);
    if (isNaN(t)) continue;
    if (kv && typeof kv === "object" && !Array.isArray(kv)) keys.push({ t, v: vec(kv.post ?? kv.pre ?? 0), i: kv.lerp_mode === "catmullrom" ? "smooth" : "linear", pre: kv.pre != null ? vec(kv.pre) : null });
    else keys.push({ t, v: vec(kv), i: "linear" });
  }
  keys.sort((a, b) => a.t - b.t);
  for (let i = 1; i < keys.length; i++) if (keys[i].pre && JSON.stringify(keys[i].pre) !== JSON.stringify(keys[i].v)) keys[i - 1].i = "step";
  keys.forEach((k) => delete k.pre);
  return keys;
}
export function animsFromJSON(json, p) {
  const out = [];
  for (const name in json.animations || {}) {
    const a = json.animations[name], an = newAnim(name.split(".").pop() || "anim");
    an.loop = a.loop === true || a.loop === "true" ? "loop" : a.loop === "hold_on_last_frame" ? "hold" : "once";
    an.trigger = "none";
    let maxT = 0, any = false;
    for (const bname in a.bones || {}) {
      const bone = p.bones.find((b) => b.name.toLowerCase() === bname.toLowerCase()); if (!bone) continue;
      const tr = trackOf(an, bone.id, true), bj = a.bones[bname];
      for (const [ch, key] of [["rot", "rotation"], ["pos", "position"], ["scl", "scale"]]) { tr[ch] = parseChannel(bj[key]); for (const k of tr[ch]) maxT = Math.max(maxT, k.t); if (tr[ch].length) any = true; }
    }
    an.length = num(a.animation_length) || maxT || 1;
    if (typeof an.length !== "number") an.length = maxT || 1;
    if (any) out.push(an);
  }
  return out;
}

// ---------------------------------------------------------------- Blockbench（.bbmodel）
const bbRot = (r) => [-r[0], -r[1], r[2]];
const negS = (x) => (typeof x === "number" ? -x : `-(${x})`);
export function bbmodel(p) {
  const ids = new Map(p.bones.map((b) => [b.id, uuid()])), elements = [];
  const el = (c, b) => {
    const e = {
      name: c.name || b.name, box_uv: !c.faces, rescale: false, locked: false, render_order: "default", allow_mirror_modeling: true,
      from: [r4(-(c.origin[0] + c.size[0])), c.origin[1], c.origin[2]], to: [r4(-c.origin[0]), r4(c.origin[1] + c.size[1]), r4(c.origin[2] + c.size[2])],
      autouv: 0, color: 0, inflate: c.inflate || 0, origin: c.pivot ? [-c.pivot[0], c.pivot[1], c.pivot[2]] : [-b.pivot[0], b.pivot[1], b.pivot[2]],
      faces: {}, type: "cube", uuid: uuid(),
    };
    if (nz(c.rotation)) e.rotation = bbRot(c.rotation);
    if (!c.faces) e.uv_offset = [c.uv[0], c.uv[1]];
    if (c.mirror) e.mirror_uv = true;
    const R = c.faces || boxRegions(c);
    for (const f of FACES) {
      const r = R[f];
      e.faces[f] = r ? { uv: f === "down" ? [r.u, r.v + r.h, r.u + r.w, r.v] : [r.u, r.v, r.u + r.w, r.v + r.h], texture: 0 } : { uv: [0, 0, 0, 0], texture: null };
    }
    elements.push(e);
    return e.uuid;
  };
  const node = (b) => ({
    name: b.name, origin: [-b.pivot[0], b.pivot[1], b.pivot[2]], rotation: bbRot(b.rotation), color: 0, uuid: ids.get(b.id), export: true, mirror_uv: !!b.mirror,
    isOpen: true, locked: false, visibility: true, autouv: 0,
    children: [...b.cubes.map((c) => el(c, b)), ...p.bones.filter((x) => x.parent === b.id).map(node)],
  });
  const outliner = orderedBones(p).filter((b) => !b.parent || !boneById(p, b.parent)).map(node);
  const vb = visibleBounds(p);
  const bbv = (ch, v) => (ch === "rot" ? { x: negS(v[0]), y: negS(v[1]), z: v[2] } : ch === "pos" ? { x: negS(v[0]), y: v[1], z: v[2] } : { x: v[0], y: v[1], z: v[2] });
  return {
    meta: { format_version: "4.10", model_format: p.kind === "block" ? "bedrock_block" : "bedrock", box_uv: !p.bones.some((b) => b.cubes.some((c) => c.faces)) },
    name: p.ident, model_identifier: `${p.ns}.${p.ident}`, visible_box: [vb.w, vb.h, vb.off[1]], variable_placeholders: "", variable_placeholder_buttons: [], timeline_setups: [], unhandled_root_fields: {},
    resolution: { width: p.geomW, height: p.geomH }, elements, outliner,
    textures: [{ path: "", name: `${p.ident}.png`, folder: "", namespace: "", id: "0", width: p.tex.w, height: p.tex.h, uv_width: p.geomW, uv_height: p.geomH, particle: false, layers_enabled: false, sync_to_project: "", render_mode: "default", render_sides: "auto", frame_time: 1, frame_order_type: "loop", frame_order: "", frame_interpolate: false, visible: true, internal: true, saved: false, uuid: uuid(), relative_path: "", source: p.tex.canvas.toDataURL("image/png") }],
    animations: p.anims.map((a) => ({
      uuid: uuid(), name: animName(p, a), loop: a.loop === "loop" ? "loop" : a.loop === "hold" ? "hold" : "once", override: false, length: a.length, snapping: 20, selected: false,
      anim_time_update: "", blend_weight: "", start_delay: "", loop_delay: "",
      animators: Object.fromEntries(Object.entries(a.tracks).filter(([bid]) => ids.has(bid)).map(([bid, tr]) => [ids.get(bid), {
        name: boneById(p, bid).name, type: "bone",
        keyframes: CH.flatMap((ch) => bakeKeys(tr[ch]).map((k) => ({ channel: CH_BE[ch], data_points: [bbv(ch, k.v)], uuid: uuid(), time: k.t, color: -1, interpolation: k.i === "smooth" ? "catmullrom" : k.i === "step" ? "step" : "linear" }))),
      }])),
    })),
  };
}
export async function projectFromBB(o) {
  const fmt = o.meta?.model_format || "bedrock";
  const p = newProject(fmt === "bedrock_block" ? "block" : "entity", o.name || "model");
  p.ident = sanitizeId(o.model_identifier || o.name || "model"); p.autoUV = false;
  p.geomW = o.resolution?.width || 16; p.geomH = o.resolution?.height || 16;
  const t0 = (o.textures || [])[0];
  if (t0 && t0.source) { try { p.tex = texFromSource(await loadImage(t0.source)); } catch (e) { p.tex = makeTexture(p.geomW, p.geomH); } } else p.tex = makeTexture(p.geomW, p.geomH);
  const els = new Map((o.elements || []).map((e) => [e.uuid, e])), groupBone = new Map();
  const cubeOf = (e) => {
    const from = e.from || [0, 0, 0], to = e.to || [1, 1, 1];
    const c = newCube({ name: e.name, origin: [r4(-to[0]), from[1], from[2]], size: [r4(to[0] - from[0]), r4(to[1] - from[1]), r4(to[2] - from[2])], inflate: e.inflate || 0, mirror: !!e.mirror_uv });
    if (nz(e.rotation)) { c.rotation = bbRot(e.rotation); c.pivot = [-(e.origin || [0, 0, 0])[0], (e.origin || [0, 0, 0])[1], (e.origin || [0, 0, 0])[2]]; }
    if (e.box_uv ?? o.meta?.box_uv) c.uv = [...(e.uv_offset || [0, 0])];
    else {
      c.faces = {};
      for (const f of FACES) {
        const fc = e.faces && e.faces[f];
        if (!fc || fc.texture === null || !fc.uv) { c.faces[f] = null; continue; }
        const [u1, v1, u2, v2] = fc.uv;
        c.faces[f] = f === "down" ? { u: u1, v: v2, w: u2 - u1, h: v1 - v2 } : { u: u1, v: v1, w: u2 - u1, h: v2 - v1 };
      }
    }
    return c;
  };
  let loose = null;
  const walk = (n, parentId) => {
    const org = n.origin || [0, 0, 0];
    const b = newBone({ name: n.name || "bone", pivot: [-org[0], org[1], org[2]], rotation: n.rotation ? bbRot(n.rotation) : [0, 0, 0], mirror: n.mirror_uv });
    b.parent = parentId; p.bones.push(b); groupBone.set(n.uuid, b);
    for (const ch of n.children || []) {
      if (typeof ch === "string") { const e = els.get(ch); if (e && (e.type || "cube") === "cube") b.cubes.push(cubeOf(e)); }
      else walk(ch, b.id);
    }
  };
  for (const n of o.outliner || []) {
    if (typeof n === "string") { const e = els.get(n); if (e && (e.type || "cube") === "cube") { if (!loose) { loose = newBone({ name: "root" }); p.bones.push(loose); } loose.cubes.push(cubeOf(e)); } }
    else walk(n, null);
  }
  const fromBB = (ch, d) => { const g = (k) => num(d[k] ?? 0); return ch === "rot" ? [negS(g("x")), negS(g("y")), g("z")] : ch === "pos" ? [negS(g("x")), g("y"), g("z")] : [g("x"), g("y"), g("z")]; };
  for (const a of o.animations || []) {
    const an = newAnim(String(a.name || "anim").split(".").pop());
    an.loop = a.loop === "loop" ? "loop" : a.loop === "hold" ? "hold" : "once"; an.length = a.length || 1; an.trigger = "none";
    for (const gid in a.animators || {}) {
      const b = groupBone.get(gid); if (!b) continue;
      const tr = trackOf(an, b.id, true);
      for (const k of a.animators[gid].keyframes || []) {
        const ch = { rotation: "rot", position: "pos", scale: "scl" }[k.channel]; if (!ch || !k.data_points?.[0]) continue;
        tr[ch].push({ t: k.time || 0, v: fromBB(ch, k.data_points[0]), i: k.interpolation === "catmullrom" ? "smooth" : k.interpolation === "step" ? "step" : "linear" });
      }
      for (const ch of CH) tr[ch].sort((x, y) => x.t - y.t);
    }
    p.anims.push(an);
  }
  return p;
}

// ---------------------------------------------------------------- OBJ
function quads(p, cb) {
  const mats = boneMatrices(p, null);
  for (const b of orderedBones(p)) for (const c of b.cubes) {
    const W = cubeWorld(mats, b, c), box = cubeBox(c), R = faceRegions(c);
    for (const f of FACES) {
      const r = R[f]; if (!r || !r.w || !r.h) continue;
      const fb = faceBasis(f, box), tl = fb.tl, tr = V3.add(tl, fb.ex), bl = V3.add(tl, fb.ey), br = V3.add(tr, fb.ey);
      const P = [tl, tr, br, bl].map((q) => M4.pt(W, q)), n = V3.norm(M4.dir(W, fb.n));
      const T = [[r.u, r.v], [r.u + r.w, r.v], [r.u + r.w, r.v + r.h], [r.u, r.v + r.h]];
      const ccw = V3.dot(V3.cross(V3.sub(P[3], P[0]), V3.sub(P[1], P[0])), n) >= 0;
      cb(b, ccw ? [0, 3, 2, 1] : [0, 1, 2, 3], P, T, n);
    }
  }
}
export async function exportOBJ(p) {
  const L = [`# ${p.name} … MaYoSaBa BE STUDIO`, `mtllib ${p.ident}.mtl`], S = 1 / 16;
  let vi = 1, cur = null;
  quads(p, (b, order, P, T, n) => {
    if (cur !== b) { L.push(`o ${b.name}`, `usemtl ${p.ident}`); cur = b; }
    for (const i of order) L.push(`v ${r4(P[i][0] * S)} ${r4(P[i][1] * S)} ${r4(P[i][2] * S)}`);
    for (const i of order) L.push(`vt ${r4(T[i][0] / p.geomW)} ${r4(1 - T[i][1] / p.geomH)}`);
    L.push(`vn ${r4(n[0])} ${r4(n[1])} ${r4(n[2])}`);
    const vn = (vi - 1) / 4 + 1;
    L.push(`f ${vi}/${vi}/${vn} ${vi + 1}/${vi + 1}/${vn} ${vi + 2}/${vi + 2}/${vn} ${vi + 3}/${vi + 3}/${vn}`);
    vi += 4;
  });
  const mtl = `newmtl ${p.ident}\nKa 1 1 1\nKd 1 1 1\nKs 0 0 0\nd 1\nillum 1\nmap_Kd ${p.ident}.png\nmap_d ${p.ident}.png\n`;
  return zip([{ name: `${p.ident}.obj`, data: L.join("\n") + "\n" }, { name: `${p.ident}.mtl`, data: mtl }, { name: `${p.ident}.png`, data: await canvasToBytes(p.tex.canvas) }]);
}

// ---------------------------------------------------------------- glTF（Blender・Unity・Web 用）
export async function exportGLTF(p) {
  const bones = orderedBones(p), idx = new Map(bones.map((b, i) => [b.id, i]));
  const pvOf = (b) => (b ? [-b.pivot[0], b.pivot[1], b.pivot[2]] : [0, 0, 0]);
  const chunks = [], views = [], accs = [], meshes = [];
  let byteLen = 0;
  const addView = (arr, target) => {
    const bytes = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength), pad = (4 - (byteLen % 4)) % 4;
    if (pad) { chunks.push(new Uint8Array(pad)); byteLen += pad; }
    views.push({ buffer: 0, byteOffset: byteLen, byteLength: bytes.length, ...(target ? { target } : {}) }); chunks.push(bytes); byteLen += bytes.length;
    return views.length - 1;
  };
  const addAcc = (arr, type, comp, count, target, mm) => { accs.push({ bufferView: addView(arr, target), componentType: comp, count, type, ...(mm || {}) }); return accs.length - 1; };
  const nodes = bones.map((b) => {
    const par = b.parent && boneById(p, b.parent), t = V3.sub(pvOf(b), pvOf(par));
    return { name: b.name, translation: t.map(r4), rotation: quatEulerZYX(-b.rotation[0] * D2R, -b.rotation[1] * D2R, b.rotation[2] * D2R), children: [] };
  });
  bones.forEach((b, i) => {
    if (b.parent && idx.has(b.parent)) nodes[idx.get(b.parent)].children.push(i);
    const pos = [], nor = [], uv = [], ind = [], pv = pvOf(b);
    for (const c of b.cubes) {
      const box = cubeBox(c), L = cubeLocal(c), R = faceRegions(c);
      for (const f of FACES) {
        const r = R[f]; if (!r || !r.w || !r.h) continue;
        const fb = faceBasis(f, box);
        let P = [fb.tl, V3.add(fb.tl, fb.ex), V3.add(V3.add(fb.tl, fb.ex), fb.ey), V3.add(fb.tl, fb.ey)], n = fb.n;
        if (L) { P = P.map((q) => M4.pt(L, q)); n = V3.norm(M4.dir(L, n)); }
        const T = [[r.u, r.v], [r.u + r.w, r.v], [r.u + r.w, r.v + r.h], [r.u, r.v + r.h]], base = pos.length / 3;
        P.forEach((q, k) => { pos.push(q[0] - pv[0], q[1] - pv[1], q[2] - pv[2]); nor.push(...n); uv.push(T[k][0] / p.geomW, T[k][1] / p.geomH); });
        const ccw = V3.dot(V3.cross(V3.sub(P[3], P[0]), V3.sub(P[1], P[0])), n) >= 0;
        ind.push(...(ccw ? [0, 3, 2, 0, 2, 1] : [0, 1, 2, 0, 2, 3]).map((x) => x + base));
      }
    }
    if (!pos.length) return;
    const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    for (let k = 0; k < pos.length; k += 3) for (let a = 0; a < 3; a++) { mn[a] = Math.min(mn[a], pos[k + a]); mx[a] = Math.max(mx[a], pos[k + a]); }
    const aP = addAcc(new Float32Array(pos), "VEC3", 5126, pos.length / 3, 34962, { min: mn, max: mx });
    const aN = addAcc(new Float32Array(nor), "VEC3", 5126, nor.length / 3, 34962), aT = addAcc(new Float32Array(uv), "VEC2", 5126, uv.length / 2, 34962);
    const aI = addAcc(new Uint32Array(ind), "SCALAR", 5125, ind.length, 34963);
    meshes.push({ name: b.name, primitives: [{ attributes: { POSITION: aP, NORMAL: aN, TEXCOORD_0: aT }, indices: aI, material: 0 }] });
    nodes[i].mesh = meshes.length - 1;
  });
  const rootIdx = nodes.length;
  nodes.push({ name: p.ident, rotation: [0, 1, 0, 0], scale: [1 / 16, 1 / 16, 1 / 16], children: bones.map((b, i) => (!b.parent || !idx.has(b.parent) ? i : -1)).filter((i) => i >= 0) });
  const animations = [];
  for (const a of p.anims) {
    const fps = 20, n = Math.max(2, Math.round(a.length * fps) + 1), times = new Float32Array(n);
    for (let k = 0; k < n; k++) times[k] = Math.min(a.length, k / fps);
    const tAcc = addAcc(times, "SCALAR", 5126, n, null, { min: [0], max: [a.length] });
    const samplers = [], channels = [];
    const poses = [...times].map((t) => evalAnim(a, t, { life: t }));
    for (const bid in a.tracks) {
      if (!idx.has(bid)) continue;
      const b = boneById(p, bid), ni = idx.get(bid), par = b.parent && boneById(p, b.parent), base = V3.sub(pvOf(b), pvOf(par));
      const tr = new Float32Array(n * 3), ro = new Float32Array(n * 4), sc = new Float32Array(n * 3);
      poses.forEach((pose, k) => {
        const ps = pose.get(bid) || { rot: [0, 0, 0], pos: [0, 0, 0], scl: [1, 1, 1] }, r = [b.rotation[0] + ps.rot[0], b.rotation[1] + ps.rot[1], b.rotation[2] + ps.rot[2]];
        tr.set([base[0] - ps.pos[0], base[1] + ps.pos[1], base[2] + ps.pos[2]], k * 3);
        ro.set(quatEulerZYX(-r[0] * D2R, -r[1] * D2R, r[2] * D2R), k * 4); sc.set(ps.scl, k * 3);
      });
      for (const [path, arr, type] of [["translation", tr, "VEC3"], ["rotation", ro, "VEC4"], ["scale", sc, "VEC3"]]) {
        samplers.push({ input: tAcc, output: addAcc(arr, type, 5126, n), interpolation: "LINEAR" });
        channels.push({ sampler: samplers.length - 1, target: { node: ni, path } });
      }
    }
    if (channels.length) animations.push({ name: a.name, samplers, channels });
  }
  const bin = new Uint8Array(byteLen); let o = 0; for (const c of chunks) { bin.set(c, o); o += c.length; }
  const gltf = {
    asset: { version: "2.0", generator: "MaYoSaBa BE STUDIO" }, scene: 0, scenes: [{ name: p.name, nodes: [rootIdx] }], nodes, meshes,
    materials: [{ name: p.ident, pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 1 }, alphaMode: "MASK", alphaCutoff: 0.5, doubleSided: false }],
    textures: [{ sampler: 0, source: 0 }], samplers: [{ magFilter: 9728, minFilter: 9728, wrapS: 33071, wrapT: 33071 }],
    images: [{ uri: p.tex.canvas.toDataURL("image/png") }], buffers: [{ byteLength: byteLen, uri: "data:application/octet-stream;base64," + b64(bin) }], bufferViews: views, accessors: accs,
    ...(animations.length ? { animations } : {}),
  };
  return new Blob([JSON.stringify(gltf)], { type: "model/gltf+json" });
}

// ---------------------------------------------------------------- パック（mcpack・mcaddon）
function bump(p) {
  const m = p.meta;
  if (!m.packs) m.packs = { rp: uuid(), rpm: uuid(), bp: uuid(), bpm: uuid(), sk: uuid(), skm: uuid(), ver: [1, 0, 0] };
  else m.packs.ver = [m.packs.ver[0], m.packs.ver[1], m.packs.ver[2] + 1];
  return m.packs.ver.slice();
}
const manifest = (name, desc, h, modules, ver, minEng, author, extra = {}) => ({
  format_version: 2, header: { name, description: desc, uuid: h, version: ver, min_engine_version: minEng }, modules,
  metadata: { authors: [author || "BE STUDIO"], generated_with: { mayosaba_be_studio: ["1.0.0"] } }, ...extra,
});
// パックのフォルダ名（ほかの作品とかぶらないように、パックの ID の先頭を付ける）
const folder = (s, p) => `${sanitizeId(s, p.ident)}_${p.meta.packs.rp.slice(0, 4)}`;
function lang(lines) { return lines.join("\n") + "\n"; }

export const BEHAVIORS = [
  ["wander", "のんびり歩き回る"], ["statue", "置物（動かない）"], ["hostile", "敵（おそってくる）"], ["fly", "空を飛ぶ"],
];
function entityComponents(p, o) {
  const s = p.settings, b = computeBounds(p), sc = s.scale || 1;
  const w = b ? Math.max(0.2, Math.min(4, (Math.max(b.max[0] - b.min[0], b.max[2] - b.min[2]) / 16) * sc)) : 0.6;
  const hh = b ? Math.max(0.2, Math.min(6, ((b.max[1] - Math.min(0, b.min[1])) / 16) * sc)) : 1;
  const C = {
    "minecraft:type_family": { family: [p.ident, s.behavior === "hostile" ? "monster" : "mob"] },
    "minecraft:health": { value: s.health, max: s.health },
    "minecraft:collision_box": { width: r4(w), height: r4(hh) },
    "minecraft:physics": {}, "minecraft:pushable": { is_pushable: s.behavior !== "statue", is_pushable_by_piston: true },
    "minecraft:nameable": {}, "minecraft:breathable": { total_supply: 15, suffocate_time: 0 },
  };
  if (sc !== 1) C["minecraft:scale"] = { value: sc };
  if (s.fireproof) C["minecraft:fire_immune"] = {};
  if (s.behavior === "statue") {
    C["minecraft:knockback_resistance"] = { value: 1 };
    C["minecraft:damage_sensor"] = { triggers: [{ cause: "all", deals_damage: !s.invincible }] };
  } else {
    C["minecraft:movement"] = { value: s.speed };
    C["minecraft:jump.static"] = {};
    C["minecraft:behavior.float"] = { priority: 0 };
    C["minecraft:behavior.look_at_player"] = { priority: 7, look_distance: 6, probability: 0.02 };
    C["minecraft:behavior.random_look_around"] = { priority: 8 };
    if (s.behavior === "fly") {
      C["minecraft:physics"] = { has_gravity: false };
      C["minecraft:can_fly"] = {};
      C["minecraft:flying_speed"] = { value: Math.max(0.05, s.speed * 0.6) };
      C["minecraft:movement.hover"] = {};
      C["minecraft:navigation.hover"] = { can_path_over_water: true, can_sink: false, can_pass_doors: false, can_path_from_air: true, avoid_water: true, avoid_damage_blocks: true, avoid_sun: false };
      C["minecraft:behavior.random_hover"] = { priority: 6, xz_dist: 8, y_dist: 4, y_offset: -1, interval: 1, hover_height: [1, 4] };
      delete C["minecraft:behavior.float"]; delete C["minecraft:jump.static"];
    } else {
      C["minecraft:movement.basic"] = {};
      C["minecraft:navigation.walk"] = { can_walk: true, avoid_water: true, avoid_damage_blocks: true, can_pass_doors: true, can_open_doors: false };
      C["minecraft:behavior.random_stroll"] = { priority: 6, speed_multiplier: 1 };
    }
    if (s.behavior === "hostile") {
      C["minecraft:attack"] = { damage: s.damage };
      C["minecraft:behavior.melee_attack"] = { priority: 3, speed_multiplier: 1.2, track_target: true };
      C["minecraft:behavior.nearest_attackable_target"] = { priority: 2, must_see: true, reselect_targets: true, entity_types: [{ filters: { test: "is_family", subject: "other", value: "player" }, max_dist: 16 }] };
      C["minecraft:behavior.hurt_by_target"] = { priority: 1 };
    } else if (s.behavior !== "fly") {
      C["minecraft:behavior.panic"] = { priority: 1, speed_multiplier: 1.4 };
    }
  }
  return C;
}
export async function buildEntityAddon(p, o) {
  const ns = p.ns, id = p.ident, full = `${ns}:${id}`, ver = bump(p), P = p.meta.packs, F = folder(o.name || id, p);
  const files = [], RP = `${F}_RP/`, BP = `${F}_BP/`, png = await canvasToBytes(p.tex.canvas);
  const anims = p.anims.filter((a) => Object.keys(a.tracks).length), animMap = {}, animate = [];
  for (const a of anims) { const short = sanitizeId(a.name, "anim"); animMap[short] = animName(p, a); if (a.trigger === "none") continue; animate.push(a.trigger === "always" ? short : { [short]: TRIGGER_MOLANG[a.trigger] }); }
  const desc = { identifier: full, materials: { default: "entity_alphatest" }, textures: { default: `textures/entity/${ns}/${id}` }, geometry: { default: geoId(p) }, render_controllers: ["controller.render.default"], spawn_egg: { base_color: o.egg1, overlay_color: o.egg2 } };
  if (anims.length) { desc.animations = animMap; if (animate.length) desc.scripts = { animate }; }
  const minEng = [1, 21, 0];
  if (o.rp !== false) {
    files.push({ name: RP + "manifest.json", data: jsonStr(manifest(`${o.name}（リソース）`, o.desc || "BE STUDIO で作ったモブ", P.rp, [{ type: "resources", uuid: P.rpm, version: ver }], ver, minEng, o.author)) });
    if (o.icon) files.push({ name: RP + "pack_icon.png", data: o.icon });
    files.push({ name: RP + `entity/${id}.entity.json`, data: jsonStr({ format_version: "1.10.0", "minecraft:client_entity": { description: desc } }) });
    files.push({ name: RP + `models/entity/${id}.geo.json`, data: jsonStr(geoJSON(p, o.fmt || "1.12.0")) });
    files.push({ name: RP + `textures/entity/${ns}/${id}.png`, data: png });
    if (anims.length) files.push({ name: RP + `animations/${id}.animation.json`, data: jsonStr(animJSON({ ...p, anims })) });
    files.push({ name: RP + "texts/en_US.lang", data: lang([`entity.${full}.name=${o.name}`, `item.spawn_egg.entity.${full}.name=Spawn ${o.name}`]) });
    files.push({ name: RP + "texts/ja_JP.lang", data: lang([`entity.${full}.name=${o.name}`, `item.spawn_egg.entity.${full}.name=${o.name}のスポーンエッグ`]) });
    files.push({ name: RP + "texts/languages.json", data: jsonStr(["en_US", "ja_JP"]) });
  }
  if (o.bp !== false) {
    files.push({ name: BP + "manifest.json", data: jsonStr(manifest(`${o.name}（ビヘイビア）`, o.desc || "BE STUDIO で作ったモブ", P.bp, [{ type: "data", uuid: P.bpm, version: ver }], ver, minEng, o.author, { dependencies: [{ uuid: P.rp, version: ver }] })) });
    if (o.icon) files.push({ name: BP + "pack_icon.png", data: o.icon });
    files.push({ name: BP + `entities/${id}.json`, data: jsonStr({ format_version: "1.21.0", "minecraft:entity": { description: { identifier: full, is_spawnable: true, is_summonable: true, is_experimental: false }, components: entityComponents(p, o) } }) });
  }
  return { blob: zip(files), ver };
}
function merImages(p) {
  const t = p.tex, s = p.settings, mer = document.createElement("canvas"), hm = document.createElement("canvas");
  mer.width = hm.width = t.w; mer.height = hm.height = t.h;
  const a = mer.getContext("2d"), b = hm.getContext("2d"), A = a.createImageData(t.w, t.h), B = b.createImageData(t.w, t.h), d = t.img.data;
  for (let i = 0; i < d.length; i += 4) {
    const lum = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
    const emi = s.light > 0 ? Math.max(0, (lum - 0.55) / 0.45) * 255 : 0;
    A.data[i] = Math.round((s.metal || 0) * 255); A.data[i + 1] = Math.round(emi); A.data[i + 2] = Math.round(Math.min(1, Math.max(0, (s.rough ?? 0.8) + (0.5 - lum) * 0.2)) * 255); A.data[i + 3] = 255;
    const hv = Math.round(lum * 255); B.data[i] = B.data[i + 1] = B.data[i + 2] = hv; B.data[i + 3] = 255;
  }
  a.putImageData(A, 0, 0); b.putImageData(B, 0, 0);
  return { mer, hm };
}
export async function buildBlockAddon(p, o) {
  const ns = p.ns, id = p.ident, full = `${ns}:${id}`, ver = bump(p), P = p.meta.packs, F = folder(o.name || id, p), s = p.settings;
  const files = [], RP = `${F}_RP/`, BP = `${F}_BP/`, texKey = `${ns}_${id}`, b = computeBounds(p);
  let alpha = false; const d = p.tex.img.data; for (let i = 3; i < d.length; i += 4) if (d[i] < 255) { alpha = true; break; }
  const clampBox = () => {
    if (!b) return { origin: [-8, 0, -8], size: [16, 16, 16] };
    const x0 = Math.max(-8, Math.round(-b.max[0])), x1 = Math.min(8, Math.round(-b.min[0])), y0 = Math.max(0, Math.round(b.min[1])), y1 = Math.min(16, Math.round(b.max[1]));
    const z0 = Math.max(-8, Math.round(b.min[2])), z1 = Math.min(8, Math.round(b.max[2]));
    return { origin: [x0, y0, z0], size: [Math.max(1, x1 - x0), Math.max(1, y1 - y0), Math.max(1, z1 - z0)] };
  };
  const box = clampBox(), avg = avgColor(p.tex);
  const comps = {
    "minecraft:geometry": geoId(p),
    "minecraft:material_instances": { "*": { texture: texKey, render_method: alpha ? "alpha_test" : "opaque" } },
    "minecraft:collision_box": o.noCollision ? false : box, "minecraft:selection_box": box,
    "minecraft:destructible_by_mining": { seconds_to_destroy: s.hardness }, "minecraft:destructible_by_explosion": { explosion_resistance: Math.round(s.hardness * 3) },
    "minecraft:map_color": rgbToHex(avg),
  };
  if (s.light > 0) comps["minecraft:light_emission"] = Math.min(15, Math.round(s.light));
  if (alpha) comps["minecraft:light_dampening"] = 0;
  const pbr = !!s.pbr, minEng = pbr ? [1, 21, 120] : [1, 21, 40];
  files.push({ name: RP + "manifest.json", data: jsonStr(manifest(`${o.name}（リソース）`, o.desc || "BE STUDIO で作ったブロック", P.rp, [{ type: "resources", uuid: P.rpm, version: ver }], ver, minEng, o.author, pbr ? { capabilities: ["pbr"] } : {})) });
  files.push({ name: BP + "manifest.json", data: jsonStr(manifest(`${o.name}（ビヘイビア）`, o.desc || "BE STUDIO で作ったブロック", P.bp, [{ type: "data", uuid: P.bpm, version: ver }], ver, minEng, o.author, { dependencies: [{ uuid: P.rp, version: ver }] })) });
  if (o.icon) { files.push({ name: RP + "pack_icon.png", data: o.icon }); files.push({ name: BP + "pack_icon.png", data: o.icon }); }
  files.push({ name: BP + `blocks/${id}.json`, data: jsonStr({ format_version: "1.21.40", "minecraft:block": { description: { identifier: full, menu_category: { category: "construction" } }, components: comps } }) });
  files.push({ name: RP + `models/blocks/${id}.geo.json`, data: jsonStr(geoJSON(p, "1.12.0")) });
  files.push({ name: RP + `textures/blocks/${ns}/${id}.png`, data: await canvasToBytes(p.tex.canvas) });
  files.push({ name: RP + "textures/terrain_texture.json", data: jsonStr({ resource_pack_name: F, texture_name: "atlas.terrain", padding: 8, num_mip_levels: 4, texture_data: { [texKey]: { textures: `textures/blocks/${ns}/${id}` } } }) });
  files.push({ name: RP + "blocks.json", data: jsonStr({ format_version: [1, 1, 0], [full]: { sound: s.sound || "stone" } }) });
  if (pbr) {
    const { mer, hm } = merImages(p);
    files.push({ name: RP + `textures/blocks/${ns}/${id}_mer.png`, data: await canvasToBytes(mer) });
    files.push({ name: RP + `textures/blocks/${ns}/${id}_height.png`, data: await canvasToBytes(hm) });
    files.push({ name: RP + `textures/blocks/${ns}/${id}.texture_set.json`, data: jsonStr({ format_version: "1.16.100", "minecraft:texture_set": { color: id, metalness_emissive_roughness: `${id}_mer`, heightmap: `${id}_height` } }) });
  }
  files.push({ name: RP + "texts/en_US.lang", data: lang([`tile.${full}.name=${o.name}`]) });
  files.push({ name: RP + "texts/ja_JP.lang", data: lang([`tile.${full}.name=${o.name}`]) });
  files.push({ name: RP + "texts/languages.json", data: jsonStr(["en_US", "ja_JP"]) });
  return { blob: zip(files), ver };
}
// スキンパック（skins: [{name, png(Uint8Array), slim}]）
export function buildSkinPack(p, o) {
  const ver = bump(p), P = p.meta.packs, sid = sanitizeId(o.packId || o.name, p.ident) + "_" + P.sk.slice(0, 4);
  const skins = o.skins.map((s, i) => ({ loc: `skin${i + 1}`, ...s }));
  const files = [
    { name: "manifest.json", data: jsonStr({ format_version: 1, header: { name: o.name, uuid: P.sk, version: ver }, modules: [{ type: "skin_pack", uuid: P.skm, version: ver }] }) },
    { name: "skins.json", data: jsonStr({ skins: skins.map((s) => ({ localization_name: s.loc, geometry: s.slim ? "geometry.humanoid.customSlim" : "geometry.humanoid.custom", texture: `${s.loc}.png`, type: "free" })), serialize_name: sid, localization_name: sid }) },
    { name: "texts/en_US.lang", data: lang([`skinpack.${sid}=${o.name}`, ...skins.map((s) => `skin.${sid}.${s.loc}=${s.name}`)]) },
    { name: "texts/ja_JP.lang", data: lang([`skinpack.${sid}=${o.name}`, ...skins.map((s) => `skin.${sid}.${s.loc}=${s.name}`)]) },
    { name: "texts/languages.json", data: jsonStr(["en_US", "ja_JP"]) },
    ...skins.map((s) => ({ name: `${s.loc}.png`, data: s.png })),
  ];
  if (o.icon) files.push({ name: "pack_icon.png", data: o.icon });
  return { blob: zip(files), ver };
}

// ---------------------------------------------------------------- ファイルを読む（何のファイルか見分ける）
export async function readAny(file) {
  const name = file.name.toLowerCase();
  if (/\.(png|jpe?g|webp|gif)$/.test(name)) return { type: "image", image: await loadImage(await readFile(file, "dataurl")), name: file.name };
  if (/\.(zip|mcpack|mcaddon)$/.test(name)) return readPack(await unzip(await readFile(file, "buffer")), file.name);
  const text = await readFile(file, "text");
  let json;
  try { json = parseJSONLoose(text); } catch (e) { throw new Error("JSON として読めませんでした（ファイルがこわれているかもしれません）"); }
  if (/\.bbmodel$/.test(name) || (json.meta && json.elements)) return { type: "bbmodel", json, name: file.name };
  if (json.animations) return { type: "anim", json, name: file.name };
  const geos = readGeos(json);
  if (geos.length) return { type: "geo", geos, name: file.name };
  if (json.skins) throw new Error("skins.json だけでは読めません。スキンパックの .mcpack（ZIP）ごと読みこんでください");
  throw new Error("このファイルの形式はわかりませんでした");
}
async function readPack(files, fname) {
  const text = (n) => dec.decode(files.get(n));
  const skinsName = [...files.keys()].find((k) => /(^|\/)skins\.json$/i.test(k));
  if (skinsName) {
    const base = skinsName.replace(/skins\.json$/i, ""), sj = parseJSONLoose(text(skinsName)), out = [];
    for (const s of sj.skins || []) {
      const bytes = files.get(base + s.texture); if (!bytes) continue;
      out.push({ name: s.localization_name || s.texture, slim: /slim/i.test(s.geometry || ""), image: await loadImage(bytesToDataURL(bytes)) });
    }
    return { type: "skinpack", skins: out, name: fname };
  }
  const geos = [], textures = new Map(), anims = [], clients = [];
  for (const [k, v] of files) {
    if (/\.png$/i.test(k)) textures.set(k, v);
    else if (/\.json$/i.test(k)) {
      let j; try { j = parseJSONLoose(dec.decode(v)); } catch (e) { continue; }
      if (j.animations) anims.push(j);
      else if (j["minecraft:client_entity"]) clients.push(j["minecraft:client_entity"]);
      else for (const g of readGeos(j)) geos.push({ ...g, file: k });
    }
  }
  if (!geos.length) {
    const pngs = [...textures.keys()];
    if (pngs.length) return { type: "images", images: await Promise.all(pngs.slice(0, 24).map(async (k) => ({ name: k, image: await loadImage(bytesToDataURL(textures.get(k))) }))), name: fname };
    throw new Error("モデルもスキンも見つかりませんでした");
  }
  // モデルに合うテクスチャを、エンティティのファイルからさがす
  for (const g of geos) {
    const ce = clients.find((c) => Object.values(c.description?.geometry || {}).includes(g.id));
    const tpath = ce ? Object.values(ce.description?.textures || {})[0] : null;
    let key = tpath ? [...textures.keys()].find((k) => k.replace(/\.png$/i, "").endsWith(tpath)) : null;
    if (!key) { const short = g.id.split(".").pop(); key = [...textures.keys()].find((k) => k.toLowerCase().includes(short.toLowerCase())); }
    g.texture = key ? await loadImage(bytesToDataURL(textures.get(key))) : null;
  }
  return { type: "pack", geos, anims, name: fname };
}
