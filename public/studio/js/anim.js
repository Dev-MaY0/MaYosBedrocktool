// =====================================================================
//  BE スタジオ … アニメーション（キーフレーム・Molang・ワンクリックのプリセット）
//  値は統合版の .animation.json と同じ（回転は度・位置はドット）
//  制作: MaYo (mayo01297)  二次配布禁止
// =====================================================================
import { uid, r4 } from "./util.js";
import { mirrorName, boneByName } from "./model.js";

export const INTERPS = [["smooth", "なめらか"], ["linear", "まっすぐ"], ["step", "パッと切りかえ"], ["easeIn", "ゆっくり始まる"], ["easeOut", "ゆっくり止まる"], ["easeInOut", "ゆっくり→ゆっくり"], ["bounce", "はねる"], ["elastic", "ぷるん"]];
export const NATIVE = new Set(["smooth", "linear", "step"]);
export const LOOPS = [["loop", "くりかえす"], ["once", "1 回だけ"], ["hold", "最後で止まる"]];
export const TRIGGERS = [["always", "いつも"], ["moving", "歩いているとき"], ["still", "止まっているとき"], ["target", "敵を見つけたとき"], ["hurt", "ダメージを受けたとき"], ["none", "使わない（自分で設定）"]];
export const TRIGGER_MOLANG = { moving: "query.modified_move_speed > 0.1", still: "query.modified_move_speed < 0.1", target: "query.has_target", hurt: "query.hurt_time > 0" };
export const CH = ["rot", "pos", "scl"];
export const CH_JP = { rot: "回転", pos: "位置", scl: "大きさ" };
export const CH_BE = { rot: "rotation", pos: "position", scl: "scale" };

export function newAnim(name = "new_animation") { return { id: uid(), name, loop: "loop", length: 1, tracks: {}, trigger: "always" }; }
export function trackOf(anim, boneId, make) { if (!anim.tracks[boneId] && make) anim.tracks[boneId] = { rot: [], pos: [], scl: [] }; return anim.tracks[boneId] || null; }

// ---------------------------------------------------------------- Molang（プレビュー用のかんたん版）
const cache = new Map();
export function molang(src) {
  if (typeof src === "number") return () => src;
  const s = String(src).trim();
  if (cache.has(s)) return cache.get(s);
  let fn;
  try { fn = compile(s); } catch (e) { fn = () => 0; }
  cache.set(s, fn);
  return fn;
}
export function isMolangOk(s) { try { compile(String(s)); return true; } catch (e) { return false; } }
function compile(src) {
  let s = src.replace(/\breturn\b/g, "").split(";").map((x) => x.trim()).filter(Boolean)[0] || "0";
  const toks = s.match(/\d*\.\d+f?|\d+f?|[A-Za-z_][\w.]*|&&|\|\||[<>=!]=|[-+*/(),?:<>!]/g) || [];
  let i = 0;
  const peek = () => toks[i], next = () => toks[i++], eat = (t) => { if (toks[i] !== t) throw new Error("molang"); i++; };
  const FN = {
    "math.sin": (a) => Math.sin((a * Math.PI) / 180), "math.cos": (a) => Math.cos((a * Math.PI) / 180), "math.abs": Math.abs, "math.sqrt": Math.sqrt,
    "math.floor": Math.floor, "math.ceil": Math.ceil, "math.round": Math.round, "math.trunc": Math.trunc, "math.exp": Math.exp, "math.ln": Math.log,
    "math.pow": Math.pow, "math.min": Math.min, "math.max": Math.max, "math.mod": (a, b) => a % b, "math.clamp": (v, a, b) => Math.min(Math.max(v, a), b),
    "math.lerp": (a, b, t) => a + (b - a) * t, "math.random": (a, b) => (a + b) / 2, "math.random_integer": (a, b) => Math.round((a + b) / 2), "math.asin": (a) => (Math.asin(a) * 180) / Math.PI,
    "math.acos": (a) => (Math.acos(a) * 180) / Math.PI, "math.atan": (a) => (Math.atan(a) * 180) / Math.PI, "math.atan2": (a, b) => (Math.atan2(a, b) * 180) / Math.PI,
    "math.hermite_blend": (t) => 3 * t * t - 2 * t * t * t, "math.die_roll": () => 0,
  };
  const ident = (raw) => {
    let n = raw.toLowerCase().replace(/^q\./, "query.").replace(/^v\./, "variable.").replace(/^t\./, "temp.").replace(/^c\./, "context.");
    if (peek() === "(") {
      next(); const args = [];
      if (peek() !== ")") { args.push(expr()); while (peek() === ",") { next(); args.push(expr()); } }
      eat(")");
      const f = FN[n] || (() => 0);
      return (e) => f(...args.map((a) => a(e)));
    }
    if (n === "math.pi") return () => Math.PI;
    if (n === "query.anim_time") return (e) => e.t;
    if (n === "query.life_time" || n === "query.time_stamp") return (e) => e.life;
    if (n === "query.modified_move_speed" || n === "query.ground_speed" || n === "query.is_moving" || n === "query.is_on_ground" || n === "query.is_alive") return (e) => e.speed;
    if (n === "query.modified_distance_moved" || n === "query.walk_distance") return (e) => e.life * 4 * e.speed;
    if (n === "query.delta_time") return () => 1 / 60;
    if (n === "true") return () => 1;
    if (n === "false" || n === "this") return () => 0;
    return () => 0;
  };
  function prim() {
    const t = next();
    if (t == null) throw new Error("molang");
    if (t === "(") { const v = expr(); eat(")"); return v; }
    if (t === "-") { const v = prim(); return (e) => -v(e); }
    if (t === "+") return prim();
    if (t === "!") { const v = prim(); return (e) => (v(e) ? 0 : 1); }
    if (/^[\d.]/.test(t)) { const n = parseFloat(t); return () => n; }
    if (/^[A-Za-z_]/.test(t)) return ident(t);
    throw new Error("molang");
  }
  const bin = (sub, ops) => () => {
    let a = sub();
    while (ops[peek()]) { const op = ops[next()], b = sub(), x = a; a = (e) => op(x(e), b(e)); }
    return a;
  };
  const mulx = bin(prim, { "*": (a, b) => a * b, "/": (a, b) => (b ? a / b : 0) });
  const addx = bin(mulx, { "+": (a, b) => a + b, "-": (a, b) => a - b });
  const cmpx = bin(addx, { "<": (a, b) => +(a < b), ">": (a, b) => +(a > b), "<=": (a, b) => +(a <= b), ">=": (a, b) => +(a >= b) });
  const eqx = bin(cmpx, { "==": (a, b) => +(a === b), "!=": (a, b) => +(a !== b) });
  const andx = bin(eqx, { "&&": (a, b) => +(a && b) });
  const orx = bin(andx, { "||": (a, b) => +(a || b) });
  function expr() {
    const c = orx();
    if (peek() === "?") { next(); const a = expr(); if (peek() === ":") { next(); const b = expr(); return (e) => (c(e) ? a(e) : b(e)); } return (e) => (c(e) ? a(e) : 0); }
    return c;
  }
  const f = expr();
  if (i < toks.length) throw new Error("molang");
  return f;
}

// ---------------------------------------------------------------- 再生（ある時間のポーズ）
const EASE = {
  easeIn: (u) => u * u, easeOut: (u) => 1 - (1 - u) * (1 - u), easeInOut: (u) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2),
  bounce: (u) => { const n = 7.5625, d = 2.75; if (u < 1 / d) return n * u * u; if (u < 2 / d) return n * (u -= 1.5 / d) * u + 0.75; if (u < 2.5 / d) return n * (u -= 2.25 / d) * u + 0.9375; return n * (u -= 2.625 / d) * u + 0.984375; },
  elastic: (u) => (u === 0 || u === 1 ? u : Math.pow(2, -10 * u) * Math.sin((u * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1),
};
const cr = (p0, p1, p2, p3, u) => 0.5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (-p0 + 3 * p1 - 3 * p2 + p3) * u * u * u);
export function keyVal(k, env) { return k.v.map((x) => (typeof x === "number" ? x : molang(x)(env))); }
export function evalChannel(keys, t, env) {
  if (!keys || !keys.length) return null;
  if (keys.length === 1 || t <= keys[0].t) return keyVal(keys[0], env);
  const last = keys[keys.length - 1];
  if (t >= last.t) return keyVal(last, env);
  let i = 0;
  while (i < keys.length - 2 && keys[i + 1].t <= t) i++;
  const a = keys[i], b = keys[i + 1], va = keyVal(a, env), vb = keyVal(b, env);
  let u = (t - a.t) / (b.t - a.t || 1);
  const m = a.i || "linear";
  if (m === "step") return va;
  if (m === "smooth") {
    const v0 = keyVal(keys[i - 1] || a, env), v3 = keyVal(keys[i + 2] || b, env);
    return va.map((_, n) => cr(v0[n], va[n], vb[n], v3[n], u));
  }
  if (EASE[m]) u = EASE[m](u);
  return va.map((x, n) => x + (vb[n] - x) * u);
}
export function animTime(anim, t) {
  const L = Math.max(0.05, anim.length || 1);
  if (anim.loop === "loop") return ((t % L) + L) % L;
  return Math.min(t, L);
}
export function evalAnim(anim, t, env = {}) {
  const e = { t, life: env.life ?? t, speed: env.speed ?? 1 }, pose = new Map();
  for (const bid in anim.tracks) {
    const tr = anim.tracks[bid];
    const rot = evalChannel(tr.rot, t, e), pos = evalChannel(tr.pos, t, e), scl = evalChannel(tr.scl, t, e);
    if (!rot && !pos && !scl) continue;
    pose.set(bid, { rot: rot || [0, 0, 0], pos: pos || [0, 0, 0], scl: scl || [1, 1, 1] });
  }
  return pose;
}
export function mergePose(a, b) {   // ふたつのアニメを足す（ゲームと同じ）
  if (!a) return b; if (!b) return a;
  const out = new Map(a);
  for (const [k, v] of b) {
    const o = out.get(k);
    out.set(k, o ? { rot: o.rot.map((x, i) => x + v.rot[i]), pos: o.pos.map((x, i) => x + v.pos[i]), scl: o.scl.map((x, i) => x * v.scl[i]) } : v);
  }
  return out;
}

// ---------------------------------------------------------------- 編集
export function setKey(anim, boneId, ch, t, v, interp) {
  const tr = trackOf(anim, boneId, true), keys = tr[ch];
  t = r4(Math.max(0, t));
  let k = keys.find((x) => Math.abs(x.t - t) < 0.005);
  if (k) { k.v = v.map((x) => (typeof x === "number" ? r4(x) : x)); if (interp) k.i = interp; }
  else { k = { t, v: v.map((x) => (typeof x === "number" ? r4(x) : x)), i: interp || (keys[0] && keys[0].i) || "smooth" }; keys.push(k); keys.sort((a, b) => a.t - b.t); }
  return k;
}
export function cleanTracks(anim) {
  for (const id in anim.tracks) { const tr = anim.tracks[id]; if (!tr.rot.length && !tr.pos.length && !tr.scl.length) delete anim.tracks[id]; }
}
export function mirrorTrackTo(p, anim, bone, phase = 0) {
  const target = boneByName(p, mirrorName(bone.name));
  if (!target || target === bone) return null;
  const tr = trackOf(anim, bone.id), L = anim.length || 1;
  if (!tr) return null;
  const neg = (x) => (typeof x === "number" ? r4(-x) : `-(${x})`);
  const map = { rot: (v) => [v[0], neg(v[1]), neg(v[2])], pos: (v) => [neg(v[0]), v[1], v[2]], scl: (v) => [...v] };
  const out = trackOf(anim, target.id, true);
  for (const ch of CH) {
    let keys = tr[ch].map((k) => ({ t: k.t, v: map[ch](k.v), i: k.i }));
    if (phase && keys.length > 1 && keys.every((k) => k.v.every((x) => typeof x === "number"))) {
      // 半分ずらす（歩くときの左右のように）。つなぎ目の値は元のカーブから読む
      const edge = evalChannel(keys, L / 2, { t: L / 2, life: L / 2, speed: 1 });
      keys = keys.filter((k) => k.t < L - 0.001).map((k) => ({ ...k, t: r4((k.t + L / 2) % L) })).filter((k) => k.t > 0.001 && k.t < L - 0.001);
      keys.push({ t: 0, v: edge.map(r4), i: keys[0] ? keys[0].i : "smooth" }, { t: L, v: edge.map(r4), i: "smooth" });
      keys.sort((a, b) => a.t - b.t);
    }
    out[ch] = keys;
  }
  return target;
}
export function loopClose(anim) {
  const L = anim.length;
  for (const id in anim.tracks) for (const ch of CH) {
    const keys = anim.tracks[id][ch]; if (!keys.length) continue;
    const first = keys[0];
    if (first.t > 0.001) keys.unshift({ t: 0, v: [...keys[keys.length - 1].v], i: first.i });
    const last = keys[keys.length - 1];
    if (Math.abs(last.t - L) > 0.001) keys.push({ t: L, v: [...keys[0].v], i: last.i });
    else last.v = [...keys[0].v];
  }
}
export function scaleTime(anim, f) {
  anim.length = r4(anim.length * f);
  for (const id in anim.tracks) for (const ch of CH) anim.tracks[id][ch].forEach((k) => (k.t = r4(k.t * f)));
}
// 統合版にないイージングを、細かいキーに変える（書き出し用）
export function bakeKeys(keys) {
  const out = [];
  for (let i = 0; i < keys.length; i++) {
    const a = keys[i], b = keys[i + 1];
    out.push({ ...a, i: NATIVE.has(a.i) ? a.i : "linear" });
    if (!b || NATIVE.has(a.i) || a.v.some((x) => typeof x !== "number") || b.v.some((x) => typeof x !== "number")) continue;
    const steps = Math.max(2, Math.round((b.t - a.t) / 0.05));
    for (let s = 1; s < steps; s++) {
      const t = a.t + ((b.t - a.t) * s) / steps;
      out.push({ t: r4(t), v: evalChannel([a, b], t, { t, life: t, speed: 1 }).map(r4), i: "linear" });
    }
  }
  return out;
}

// ---------------------------------------------------------------- 役わり（名前・位置からボーンを見つける）
export function boneRoles(p) {
  const bones = p.bones.filter((b) => !(b.cubes.length && b.cubes.every((c) => c.overlay)));
  const norm = (n) => n.toLowerCase().replace(/[\s_\-.]/g, "");
  const find = (re, ex) => bones.find((b) => re.test(norm(b.name)) && !(ex && ex.test(norm(b.name)))) || null;
  const R = {};
  R.root = bones.find((b) => /^(root|all|main|base|whole|model|everything|全体)$/.test(norm(b.name))) || null;
  const tops = p.bones.filter((b) => !b.parent || !p.bones.some((x) => x.id === b.parent));
  if (!R.root && tops.length === 1 && p.bones.length > 1) R.root = tops[0];
  R.tops = tops;
  R.head = find(/head|atama|頭|あたま/, /hat|wear|band/);
  R.body = find(/^(body|torso|chest|waist|upperbody)$|^body|からだ|体/, /root/);
  R.rightArm = find(/(right|^r)(arm|hand)|arm(right|r)$|右(腕|うで|手)/, /sleeve/);
  R.leftArm = find(/(left|^l)(arm|hand)|arm(left|l)$|左(腕|うで|手)/, /sleeve/);
  R.rightLeg = find(/(right|^r)(leg|foot)|leg(right|r)$|右(足|あし)/, /pants/);
  R.leftLeg = find(/(left|^l)(leg|foot)|leg(left|l)$|左(足|あし)/, /pants/);
  if (!R.rightArm || !R.leftArm) {
    const arms = bones.filter((b) => /arm|hand|うで|腕/.test(norm(b.name)) && !/sleeve/.test(norm(b.name)));
    for (const a of arms) { if (a.pivot[0] < 0 && !R.rightArm) R.rightArm = a; else if (a.pivot[0] > 0 && !R.leftArm) R.leftArm = a; }
  }
  const legs = bones.filter((b) => /leg|foot|あし|足/.test(norm(b.name)) && !/pants/.test(norm(b.name)));
  R.legs = { fr: null, fl: null, br: null, bl: null };
  if (legs.length >= 3) {
    const zs = legs.map((b) => b.pivot[2]), mid = (Math.min(...zs) + Math.max(...zs)) / 2;
    for (const b of legs) { const front = b.pivot[2] <= mid, right = b.pivot[0] < 0; const key = (front ? "f" : "b") + (right ? "r" : "l"); if (!R.legs[key]) R.legs[key] = b; }
    R.quad = true;
  } else if (!R.rightLeg || !R.leftLeg) {
    for (const b of legs) { if (b.pivot[0] < 0 && !R.rightLeg) R.rightLeg = b; else if (b.pivot[0] >= 0 && !R.leftLeg) R.leftLeg = b; }
  }
  const wings = bones.filter((b) => /wing|はね|羽/.test(norm(b.name)));
  R.wingL = wings.find((b) => b.pivot[0] > 0) || null; R.wingR = wings.find((b) => b.pivot[0] < 0) || null;
  R.tail = find(/tail|しっぽ|尾/);
  return R;
}

// ---------------------------------------------------------------- プリセット
export const PRESETS = [
  { id: "idle", name: "待機（息をする）", icon: "😌", trigger: "still" }, { id: "walk", name: "歩く", icon: "🚶", trigger: "moving" },
  { id: "run", name: "走る", icon: "🏃", trigger: "none" }, { id: "attack", name: "攻撃", icon: "⚔️", trigger: "target" },
  { id: "wave", name: "手をふる", icon: "👋", trigger: "none" }, { id: "jump", name: "ジャンプ", icon: "⤴️", trigger: "none" },
  { id: "hop", name: "ぴょんぴょん", icon: "🐰", trigger: "moving" }, { id: "spin", name: "くるくる回る", icon: "🌀", trigger: "none", root: true },
  { id: "float", name: "ふわふわ浮く", icon: "🎈", trigger: "always" }, { id: "look", name: "首をふる", icon: "👀", trigger: "none" },
  { id: "nod", name: "うなずく", icon: "🙆", trigger: "none" }, { id: "dance", name: "ダンス", icon: "💃", trigger: "none" },
  { id: "death", name: "たおれる", icon: "💫", trigger: "none", root: true }, { id: "flap", name: "羽ばたく", icon: "🪽", trigger: "always" },
  { id: "wag", name: "しっぽをふる", icon: "🐕", trigger: "always" },
];
const K = (t, v, i = "smooth") => ({ t, v, i });
export function makePreset(p, id) {
  const R = boneRoles(p), a = newAnim(id);
  const preset = PRESETS.find((x) => x.id === id);
  a.name = id; a.trigger = preset ? preset.trigger : "none";
  const put = (b, ch, keys) => { if (b) trackOf(a, b.id, true)[ch] = keys; };
  const sw = (b, amp, L, axis = 0, phase = 1) => { if (!b) return; const v = (s) => { const o = [0, 0, 0]; o[axis] = s * amp * phase; return o; }; put(b, "rot", [K(0, v(1)), K(L / 2, v(-1)), K(L, v(1))]); };
  const lift = (keys) => { const targets = R.root ? [R.root] : R.tops; for (const b of targets) put(b, "pos", keys.map((k) => ({ ...k, v: [...k.v] }))); };
  let need = null;
  switch (id) {
    case "idle":
      a.length = 2;
      if (R.head) put(R.head, "rot", [K(0, [0, 0, 0]), K(1, [-3, 0, 0]), K(2, [0, 0, 0])]);
      if (R.rightArm) put(R.rightArm, "rot", [K(0, [0, 0, 0]), K(1, [0, 0, 3]), K(2, [0, 0, 0])]);
      if (R.leftArm) put(R.leftArm, "rot", [K(0, [0, 0, 0]), K(1, [0, 0, -3]), K(2, [0, 0, 0])]);
      if (R.tail) put(R.tail, "rot", [K(0, [0, -8, 0]), K(1, [0, 8, 0]), K(2, [0, -8, 0])]);
      if (!R.head && !R.rightArm && (R.body || R.root)) put(R.body || R.root, "scl", [K(0, [1, 1, 1]), K(1, [1.04, 0.95, 1.04]), K(2, [1, 1, 1])]);
      break;
    case "walk": case "run": {
      const run = id === "run", L = (a.length = run ? 0.6 : 1), am = run ? 60 : 32, lm = run ? 55 : 30;
      sw(R.rightArm, am, L, 0, 1); sw(R.leftArm, am, L, 0, -1); sw(R.rightLeg, lm, L, 0, -1); sw(R.leftLeg, lm, L, 0, 1);
      sw(R.legs.fr, lm * 0.8, L, 0, 1); sw(R.legs.bl, lm * 0.8, L, 0, 1); sw(R.legs.fl, lm * 0.8, L, 0, -1); sw(R.legs.br, lm * 0.8, L, 0, -1);
      if (R.tail) put(R.tail, "rot", [K(0, [0, -15, 0]), K(L / 4, [0, 15, 0]), K(L / 2, [0, -15, 0]), K((3 * L) / 4, [0, 15, 0]), K(L, [0, -15, 0])]);
      if (R.head) put(R.head, "rot", [K(0, [0, 0, 0]), K(L / 4, [run ? 6 : 3, 0, 0]), K(L / 2, [0, 0, 0]), K((3 * L) / 4, [run ? 6 : 3, 0, 0]), K(L, [0, 0, 0])]);
      if (run && R.body && !R.quad) put(R.body, "rot", [K(0, [10, 0, 0])]);
      if (R.wingL || R.wingR) { sw(R.wingL, 10, L, 2, -1); sw(R.wingR, 10, L, 2, 1); }
      const bob = run ? 1 : 0.5;
      lift([K(0, [0, 0, 0]), K(L / 4, [0, bob, 0]), K(L / 2, [0, 0, 0]), K((3 * L) / 4, [0, bob, 0]), K(L, [0, 0, 0])]);
      break;
    }
    case "attack":
      a.length = 0.5; a.loop = "once";
      if (R.rightArm) put(R.rightArm, "rot", [K(0, [0, 0, 0]), K(0.15, [-120, 10, 0]), K(0.3, [15, 0, 0]), K(0.5, [0, 0, 0])]);
      if (R.leftArm && !R.rightArm) put(R.leftArm, "rot", [K(0, [0, 0, 0]), K(0.15, [-120, -10, 0]), K(0.3, [15, 0, 0]), K(0.5, [0, 0, 0])]);
      if (R.body && R.rightArm) put(R.body, "rot", [K(0, [0, 0, 0]), K(0.15, [0, -12, 0]), K(0.3, [0, 12, 0]), K(0.5, [0, 0, 0])]);
      if (!R.rightArm && !R.leftArm && R.head) put(R.head, "rot", [K(0, [0, 0, 0]), K(0.15, [-20, 0, 0]), K(0.3, [25, 0, 0]), K(0.5, [0, 0, 0])]);
      if (!R.rightArm) lift([K(0, [0, 0, 0]), K(0.3, [0, 0, -2]), K(0.5, [0, 0, 0])]);
      break;
    case "wave":
      a.length = 1;
      if (R.rightArm) put(R.rightArm, "rot", [K(0, [0, 0, 140]), K(0.25, [0, 0, 165]), K(0.5, [0, 0, 140]), K(0.75, [0, 0, 165]), K(1, [0, 0, 140])]);
      else if (R.leftArm) put(R.leftArm, "rot", [K(0, [0, 0, -140]), K(0.25, [0, 0, -165]), K(0.5, [0, 0, -140]), K(0.75, [0, 0, -165]), K(1, [0, 0, -140])]);
      if (R.head) put(R.head, "rot", [K(0, [0, 0, 0]), K(0.5, [0, 0, 6]), K(1, [0, 0, 0])]);
      break;
    case "jump":
      a.length = 0.9; a.loop = "once";
      lift([K(0, [0, 0, 0]), K(0.15, [0, -1.5, 0]), K(0.45, [0, 9, 0], "easeOut"), K(0.75, [0, 0, 0], "easeIn"), K(0.9, [0, 0, 0])]);
      for (const b of [R.rightLeg, R.leftLeg, R.legs.fr, R.legs.fl, R.legs.br, R.legs.bl]) if (b) put(b, "rot", [K(0, [0, 0, 0]), K(0.15, [-20, 0, 0]), K(0.45, [10, 0, 0]), K(0.9, [0, 0, 0])]);
      if (R.rightArm) put(R.rightArm, "rot", [K(0, [0, 0, 0]), K(0.45, [-30, 0, 25]), K(0.9, [0, 0, 0])]);
      if (R.leftArm) put(R.leftArm, "rot", [K(0, [0, 0, 0]), K(0.45, [-30, 0, -25]), K(0.9, [0, 0, 0])]);
      break;
    case "hop": {
      a.length = 0.8;
      lift([K(0, [0, 0, 0], "easeOut"), K(0.4, [0, 6, 0], "easeIn"), K(0.8, [0, 0, 0])]);
      const sq = R.body || R.root || R.tops[0];
      if (sq) put(sq, "scl", [K(0, [1.15, 0.85, 1.15]), K(0.15, [0.92, 1.12, 0.92]), K(0.5, [1, 1, 1]), K(0.8, [1.15, 0.85, 1.15])]);
      break;
    }
    case "spin":
      if (!R.root) { need = "root"; break; }
      a.length = 2; put(R.root, "rot", [K(0, [0, 0, 0], "linear"), K(2, [0, 360, 0], "linear")]);
      break;
    case "float":
      a.length = 3;
      lift([K(0, [0, 0, 0]), K(1.5, [0, 2.5, 0]), K(3, [0, 0, 0])]);
      if (R.rightArm) put(R.rightArm, "rot", [K(0, [0, 0, 5]), K(1.5, [0, 0, 12]), K(3, [0, 0, 5])]);
      if (R.leftArm) put(R.leftArm, "rot", [K(0, [0, 0, -5]), K(1.5, [0, 0, -12]), K(3, [0, 0, -5])]);
      break;
    case "look":
      a.length = 3; if (!R.head) { need = "head"; break; }
      put(R.head, "rot", [K(0, [0, 0, 0]), K(0.75, [0, 35, 0]), K(1.5, [0, 0, 0]), K(2.25, [0, -35, 0]), K(3, [0, 0, 0])]);
      break;
    case "nod":
      a.length = 1; if (!R.head) { need = "head"; break; }
      put(R.head, "rot", [K(0, [0, 0, 0]), K(0.25, [20, 0, 0]), K(0.5, [0, 0, 0]), K(0.75, [20, 0, 0]), K(1, [0, 0, 0])]);
      break;
    case "dance":
      a.length = 1;
      if (R.rightArm) put(R.rightArm, "rot", [K(0, [0, 0, 20]), K(0.25, [0, 0, 150]), K(0.5, [0, 0, 20]), K(0.75, [0, 0, 150]), K(1, [0, 0, 20])]);
      if (R.leftArm) put(R.leftArm, "rot", [K(0, [0, 0, -150]), K(0.25, [0, 0, -20]), K(0.5, [0, 0, -150]), K(0.75, [0, 0, -20]), K(1, [0, 0, -150])]);
      if (R.head) put(R.head, "rot", [K(0, [0, 0, -8]), K(0.5, [0, 0, 8]), K(1, [0, 0, -8])]);
      if (R.body) put(R.body, "rot", [K(0, [0, 0, 4]), K(0.5, [0, 0, -4]), K(1, [0, 0, 4])]);
      sw(R.rightLeg, 12, 1, 2, 1); sw(R.leftLeg, 12, 1, 2, 1);
      lift([K(0, [0, 0, 0]), K(0.25, [0, 1.2, 0]), K(0.5, [0, 0, 0]), K(0.75, [0, 1.2, 0]), K(1, [0, 0, 0])]);
      break;
    case "death":
      if (!R.root) { need = "root"; break; }
      a.length = 1; a.loop = "hold";
      put(R.root, "rot", [K(0, [0, 0, 0], "bounce"), K(0.7, [0, 0, 90]), K(1, [0, 0, 90])]);
      break;
    case "flap":
      a.length = 0.4;
      if (!R.wingL && !R.wingR) { need = "wing"; break; }
      if (R.wingL) put(R.wingL, "rot", [K(0, [0, 0, -10]), K(0.2, [0, 0, -75]), K(0.4, [0, 0, -10])]);
      if (R.wingR) put(R.wingR, "rot", [K(0, [0, 0, 10]), K(0.2, [0, 0, 75]), K(0.4, [0, 0, 10])]);
      break;
    case "wag":
      a.length = 0.5; if (!R.tail) { need = "tail"; break; }
      put(R.tail, "rot", [K(0, [0, -25, 0]), K(0.25, [0, 25, 0]), K(0.5, [0, -25, 0])]);
      break;
  }
  if (need) return { error: need };
  if (!Object.keys(a.tracks).length) return { error: "bones" };
  return a;
}
