// =====================================================================
//  BE スタジオ … 3D の表示（WebGL・ライブラリなし）
//  立方体だけのモデルなので、自前で軽く描く。クリックした場所の「絵のピクセル」まで計算する
//  制作: MaYo (mayo01297)  二次配布禁止
// =====================================================================
import { M4, V3 } from "./math3d.js";
import { FACES, faceRegions, faceBasis, facePoint, faceST, cubeBox, cubeLocal, boneMatrices, cubeWorld, regionPixel, getPx, texScale, computeBounds } from "./model.js";

const VS = `attribute vec3 aP; attribute vec2 aT; attribute vec3 aN; uniform mat4 uVP; uniform mat4 uM; varying vec2 vT; varying float vS;
void main(){ vec3 n = normalize((uM * vec4(aN, 0.0)).xyz); vS = 0.6*n.x*n.x + 0.8*n.z*n.z + (n.y > 0.0 ? 1.0 : 0.5)*n.y*n.y; vT = aT; gl_Position = uVP * uM * vec4(aP, 1.0); }`;
const FS = `precision mediump float; uniform sampler2D uTex; uniform vec3 uTint; uniform float uShade; varying vec2 vT; varying float vS;
void main(){ vec4 c = texture2D(uTex, vT); if (c.a < 0.5) discard; gl_FragColor = vec4(c.rgb * mix(1.0, vS, uShade) * uTint, 1.0); }`;
const VSC = `attribute vec3 aP; attribute vec4 aC; uniform mat4 uVP; uniform mat4 uM; varying vec4 vC; void main(){ vC = aC; gl_Position = uVP * uM * vec4(aP, 1.0); }`;
const FSC = `precision mediump float; varying vec4 vC; void main(){ gl_FragColor = vC; }`;

function shader(gl, type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
function program(gl, vs, fs, attrs) {
  const p = gl.createProgram(); gl.attachShader(p, shader(gl, gl.VERTEX_SHADER, vs)); gl.attachShader(p, shader(gl, gl.FRAGMENT_SHADER, fs));
  attrs.forEach((a, i) => gl.bindAttribLocation(p, i, a)); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}; for (const n of ["uVP", "uM", "uTex", "uTint", "uShade"]) u[n] = gl.getUniformLocation(p, n);
  return { p, u };
}
const AXIS_FACE = [["west", "east"], ["down", "up"], ["north", "south"]];
const I4 = M4.ident();

export class Renderer {
  constructor(canvas, o = {}) {
    this.cv = canvas;
    const gl = canvas.getContext("webgl", { antialias: true, alpha: !!o.transparent, premultipliedAlpha: false, preserveDrawingBuffer: !!o.preserve });
    if (!gl) throw new Error("WebGL が使えません");
    this.gl = gl;
    this.pm = program(gl, VS, FS, ["aP", "aT", "aN"]);
    this.pc = program(gl, VSC, FSC, ["aP", "aC"]);
    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
    this.dyn = gl.createBuffer(); this.gridBuf = gl.createBuffer(); this.gridN = 0;
    this.bufs = new Map();
    this.cam = { yaw: Math.PI - 0.6, pitch: 0.3, dist: 70, target: [0, 14, 0], fov: (36 * Math.PI) / 180 };
    this.p = null; this.pose = null; this.dirty = true; this.texRef = null; this.texVer = -1;
    this.visible = () => true;
    this.opt = { grid: true, shade: true, player: false, block: false, bg: [0.067, 0.074, 0.09, 1], transparent: !!o.transparent };
    this.selCubes = []; this.selBone = null; this.hlBone = null; this.cursors = []; this.gizmo = null;
    this.gridSize = 0; this.fixed = !!o.fixed;
  }
  setProject(p) { this.p = p; this.dirty = true; this.texRef = null; }
  markDirty() { this.dirty = true; }

  // ------------------------------------------------ カメラ
  eye() { const c = this.cam, cp = Math.cos(c.pitch); return [c.target[0] + c.dist * cp * Math.sin(c.yaw), c.target[1] + c.dist * Math.sin(c.pitch), c.target[2] + c.dist * cp * Math.cos(c.yaw)]; }
  viewProj() {
    const w = this.cv.width || 1, hh = this.cv.height || 1;
    return M4.mul(M4.persp(this.cam.fov, w / hh, 0.5, 6000), M4.lookAt(this.eye(), this.cam.target, [0, 1, 0]));
  }
  orbit(dx, dy) { this.cam.yaw -= dx * 0.0085; this.cam.pitch = Math.max(-1.55, Math.min(1.55, this.cam.pitch + dy * 0.0085)); }
  pan(dx, dy) {
    const eye = this.eye(), f = V3.norm(V3.sub(this.cam.target, eye)), r = V3.norm(V3.cross(f, [0, 1, 0])), u = V3.cross(r, f);
    const k = (2 * this.cam.dist * Math.tan(this.cam.fov / 2)) / (this.cv.clientHeight || 400);
    this.cam.target = V3.add(this.cam.target, V3.add(V3.scale(r, -dx * k), V3.scale(u, dy * k)));
  }
  zoom(f) { this.cam.dist = Math.max(6, Math.min(2500, this.cam.dist * f)); }
  frame(filter) {
    const b = this.p && computeBounds(this.p, filter);
    if (!b) { this.cam.target = [0, 8, 0]; this.cam.dist = 60; return; }
    const c = V3.scale(V3.add(b.min, b.max), 0.5), r = Math.max(4, V3.len(V3.sub(b.max, b.min)) / 2);
    this.cam.target = c; this.cam.dist = (r / Math.sin(this.cam.fov / 2)) * 1.22;
  }
  view(name) {
    const v = { front: [Math.PI, 0], back: [0, 0], right: [Math.PI / 2, 0], left: [-Math.PI / 2, 0], top: [Math.PI, 1.55], iso: [Math.PI - 0.6, 0.3] }[name];
    if (v) { this.cam.yaw = v[0]; this.cam.pitch = v[1]; }
  }
  project(pt) {
    const v = this.VP || this.viewProj(), x = pt[0], y = pt[1], z = pt[2];
    const cx = v[0] * x + v[4] * y + v[8] * z + v[12], cy = v[1] * x + v[5] * y + v[9] * z + v[13], cw = v[3] * x + v[7] * y + v[11] * z + v[15];
    if (cw <= 0) return null;
    return [((cx / cw + 1) / 2) * this.cv.clientWidth, ((1 - cy / cw) / 2) * this.cv.clientHeight];
  }
  ray(mx, my) {
    const x = (mx / (this.cv.clientWidth || 1)) * 2 - 1, y = 1 - (my / (this.cv.clientHeight || 1)) * 2;
    const inv = M4.inv(this.VP || this.viewProj()), a = M4.pt(inv, [x, y, -1]), b = M4.pt(inv, [x, y, 1]);
    return { o: a, d: V3.norm(V3.sub(b, a)) };
  }

  // ------------------------------------------------ 形を作る
  rebuild() {
    const gl = this.gl, p = this.p;
    for (const b of this.bufs.values()) gl.deleteBuffer(b.buf);
    this.bufs.clear();
    if (!p) return;
    const ku = 1 / p.geomW, kv = 1 / p.geomH;
    for (const bone of p.bones) {
      if (!bone.visible) continue;
      const a = [];
      for (const c of bone.cubes) {
        if (!c.visible || !this.visible(bone, c)) continue;
        const box = cubeBox(c), L = cubeLocal(c), R = faceRegions(c);
        for (const f of FACES) {
          const r = R[f]; if (!r) continue;
          const b = faceBasis(f, box);
          let tl = b.tl, tr = V3.add(b.tl, b.ex), bl = V3.add(b.tl, b.ey), br = V3.add(tr, b.ey), n = b.n;
          if (L) { tl = M4.pt(L, tl); tr = M4.pt(L, tr); bl = M4.pt(L, bl); br = M4.pt(L, br); n = V3.norm(M4.dir(L, n)); }
          const T = { tl: [r.u * ku, r.v * kv], tr: [(r.u + r.w) * ku, r.v * kv], bl: [r.u * ku, (r.v + r.h) * kv], br: [(r.u + r.w) * ku, (r.v + r.h) * kv] };
          const P = { tl, tr, bl, br };
          const ccw = V3.dot(V3.cross(V3.sub(bl, tl), V3.sub(tr, tl)), n) >= 0;
          for (const k of ccw ? ["tl", "bl", "tr", "tr", "bl", "br"] : ["tl", "tr", "bl", "tr", "br", "bl"]) a.push(P[k][0], P[k][1], P[k][2], T[k][0], T[k][1], n[0], n[1], n[2]);
        }
      }
      if (!a.length) continue;
      const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(a), gl.STATIC_DRAW);
      this.bufs.set(bone.id, { buf, n: a.length / 8 });
    }
    this.dirty = false;
  }
  makeGrid(R) {
    const a = [], L = (x0, z0, x1, z1, c) => a.push(x0, 0, z0, ...c, x1, 0, z1, ...c);
    for (let i = -R; i <= R; i++) {
      const major = i % 16 === 0, c = i === 0 ? null : major ? [1, 1, 1, 0.17] : [1, 1, 1, 0.045];
      if (!c) continue;
      L(i, -R, i, R, c); L(-R, i, R, i, c);
    }
    L(-R, 0, R, 0, [0.9, 0.3, 0.3, 0.6]); L(0, -R, 0, R, [0.3, 0.5, 0.95, 0.6]);
    const f = -R - 3; L(-3, f + 3, 0, f, [1, 0.55, 0.15, 0.95]); L(0, f, 3, f + 3, [1, 0.55, 0.15, 0.95]); L(0, f, 0, f + 6, [1, 0.55, 0.15, 0.95]);
    const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, this.gridBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(a), gl.STATIC_DRAW);
    this.gridN = a.length / 7; this.gridSize = R;
  }
  resize() {
    if (this.fixed) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2), w = Math.max(1, Math.round(this.cv.clientWidth * dpr)), hh = Math.max(1, Math.round(this.cv.clientHeight * dpr));
    if (this.cv.width !== w || this.cv.height !== hh) { this.cv.width = w; this.cv.height = hh; }
  }
  uploadTex() {
    const gl = this.gl, t = this.p.tex;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, t.canvas);
    this.texRef = t; this.texVer = t.ver;
  }

  // ------------------------------------------------ 描く
  draw() {
    const gl = this.gl, p = this.p;
    this.resize();
    gl.viewport(0, 0, this.cv.width, this.cv.height);
    const bg = this.opt.transparent ? [0, 0, 0, 0] : this.opt.bg;
    gl.clearColor(bg[0], bg[1], bg[2], bg[3]);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!p) return;
    if (this.texRef !== p.tex || this.texVer !== p.tex.ver) this.uploadTex();
    if (this.dirty) this.rebuild();
    const VP = (this.VP = this.viewProj());
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    const mats = (this.mats = boneMatrices(p, this.pose));
    // 床のマス目
    if (this.opt.grid) {
      const want = p.kind === "block" ? 24 : 48;
      if (this.gridSize !== want) this.makeGrid(want);
      gl.depthMask(false); this.useColor(VP, I4); this.bindColor(this.gridBuf); gl.drawArrays(gl.LINES, 0, this.gridN); gl.depthMask(true);
    }
    // モデル
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    const pm = this.pm; gl.useProgram(pm.p);
    gl.uniformMatrix4fv(pm.u.uVP, false, VP); gl.uniform1f(pm.u.uShade, this.opt.shade ? 1 : 0);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.uniform1i(pm.u.uTex, 0);
    gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1); gl.enableVertexAttribArray(2);
    for (const [id, b] of this.bufs) {
      gl.uniformMatrix4fv(pm.u.uM, false, mats.get(id) || I4);
      gl.uniform3fv(pm.u.uTint, this.hlBone && this.hlBone === id ? [1.12, 1.0, 0.86] : [1, 1, 1]);
      gl.bindBuffer(gl.ARRAY_BUFFER, b.buf);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 32, 12); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 32, 20);
      gl.drawArrays(gl.TRIANGLES, 0, b.n);
    }
    gl.disableVertexAttribArray(2);
    gl.disable(gl.CULL_FACE);
    // 参考の形（プレイヤー・1 ブロック）
    const L = [];
    if (this.opt.player) for (const [o, s] of [[[-4, 24, -4], [8, 8, 8]], [[-4, 12, -2], [8, 12, 4]], [[-8, 12, -2], [4, 12, 4]], [[4, 12, -2], [4, 12, 4]], [[-4, 0, -2], [4, 12, 4]], [[0, 0, -2], [4, 12, 4]]]) {
      const x0 = -(o[0] + s[0]) - 26, x1 = -o[0] - 26; boxLines(L, I4, { min: [x0, o[1], o[2]], max: [x1, o[1] + s[1], o[2] + s[2]] }, [0.6, 0.85, 1, 0.55]);
    }
    if (this.opt.block || p.kind === "block") boxLines(L, I4, { min: [-8, 0, -8], max: [8, 16, 8] }, [1, 0.6, 0.2, 0.35]);
    if (L.length) this.lines(L, VP, true);
    // えらんでいるパーツの線
    const S = [];
    for (const { bone, cube } of this.selCubes) boxLines(S, cubeWorld(mats, bone, cube), cubeBox(cube), [1, 0.62, 0.15, 1]);
    if (this.selBone) {
      const b = p.bones.find((x) => x.id === this.selBone);
      if (b) {
        for (const c of b.cubes) if (c.visible) boxLines(S, cubeWorld(mats, b, c), cubeBox(c), [1, 0.8, 0.35, 0.7]);
        const pv = M4.pt(mats.get(b.id) || I4, [-b.pivot[0], b.pivot[1], b.pivot[2]]), s = Math.max(0.6, this.cam.dist * 0.012);
        S.push(pv[0] - s, pv[1], pv[2], 1, 0.9, 0.2, 1, pv[0] + s, pv[1], pv[2], 1, 0.9, 0.2, 1, pv[0], pv[1] - s, pv[2], 1, 0.9, 0.2, 1, pv[0], pv[1] + s, pv[2], 1, 0.9, 0.2, 1, pv[0], pv[1], pv[2] - s, 1, 0.9, 0.2, 1, pv[0], pv[1], pv[2] + s, 1, 0.9, 0.2, 1);
      }
    }
    if (S.length) { this.lines(S, VP, false, 0.35); this.lines(S, VP, true); }
    // ペンの場所
    const C = [];
    for (const cu of this.cursors) {
      const W = cubeWorld(mats, cu.bone, cu.cube), box = cubeBox(cu.cube), n = faceBasis(cu.face, box).n, off = V3.scale(n, 0.04);
      const q = [[cu.s0, cu.t0], [cu.s1, cu.t0], [cu.s1, cu.t1], [cu.s0, cu.t1]].map(([s, t]) => M4.pt(W, V3.add(facePoint(cu.face, box, s, t), off)));
      const col = cu.color || [1, 1, 1, 1];
      for (let i = 0; i < 4; i++) C.push(...q[i], ...col, ...q[(i + 1) % 4], ...col);
    }
    if (C.length) this.lines(C, VP, false);
    // ギズモ（矢印）
    if (this.gizmo) this.drawGizmo(VP);
  }
  useColor(VP, M) { const gl = this.gl; gl.useProgram(this.pc.p); gl.uniformMatrix4fv(this.pc.u.uVP, false, VP); gl.uniformMatrix4fv(this.pc.u.uM, false, M); }
  bindColor(buf) {
    const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
  }
  lines(arr, VP, depth, alphaMul) {
    const gl = this.gl;
    if (alphaMul != null) { arr = arr.slice(); for (let i = 6; i < arr.length; i += 7) arr[i] *= alphaMul; }
    if (!depth) gl.disable(gl.DEPTH_TEST);
    this.useColor(VP, I4); gl.bindBuffer(gl.ARRAY_BUFFER, this.dyn); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.DYNAMIC_DRAW); this.bindColor(this.dyn);
    gl.drawArrays(gl.LINES, 0, arr.length / 7);
    if (!depth) gl.enable(gl.DEPTH_TEST);
  }
  tris(arr, VP) {
    const gl = this.gl; gl.disable(gl.DEPTH_TEST);
    this.useColor(VP, I4); gl.bindBuffer(gl.ARRAY_BUFFER, this.dyn); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.DYNAMIC_DRAW); this.bindColor(this.dyn);
    gl.drawArrays(gl.TRIANGLES, 0, arr.length / 7); gl.enable(gl.DEPTH_TEST);
  }
  drawGizmo(VP) {
    const g = this.gizmo, len = this.cam.dist * 0.16; g.len = len;
    const Ls = [], T = [];
    for (const ax of g.axes) {
      const hot = g.active === ax.key || g.hover === ax.key, col = hot ? [1, 1, 0.55, 1] : [...ax.col, 1];
      const tip = V3.add(g.origin, V3.scale(ax.dir, len));
      Ls.push(...g.origin, ...col, ...tip, ...col);
      cubeTris(T, tip, len * (g.mode === "size" ? 0.075 : 0.06), col);
    }
    this.lines(Ls, VP, false); this.tris(T, VP);
  }
  pickGizmo(mx, my) {
    const g = this.gizmo; if (!g || !g.len) return null;
    const o = this.project(g.origin); if (!o) return null;
    let best = null, bd = matchMedia("(pointer: coarse)").matches ? 26 : 14;
    for (const ax of g.axes) {
      const t = this.project(V3.add(g.origin, V3.scale(ax.dir, g.len))); if (!t) continue;
      const d = segDist([mx, my], o, t), dt = Math.hypot(mx - t[0], my - t[1]) * 0.7;
      const dd = Math.min(d, dt);
      if (dd < bd) { bd = dd; best = ax; }
    }
    return best;
  }
  // 矢印の方向に、マウスが何ドット動いたか（ワールドの長さで返す）
  axisDelta(ax, from, to) {
    const o = this.project(this.gizmo.origin), t = this.project(V3.add(this.gizmo.origin, V3.scale(ax.dir, this.gizmo.len)));
    if (!o || !t) return 0;
    const sv = [t[0] - o[0], t[1] - o[1]], l2 = sv[0] * sv[0] + sv[1] * sv[1];
    if (l2 < 4) return 0;
    return (((to[0] - from[0]) * sv[0] + (to[1] - from[1]) * sv[1]) / l2) * this.gizmo.len;
  }

  // ------------------------------------------------ クリックした場所
  raycast(mx, my, opt = {}) {
    const p = this.p; if (!p) return null;
    const { o, d } = this.ray(mx, my), mats = this.mats || boneMatrices(p, this.pose), k = texScale(p), hits = [];
    for (const bone of p.bones) {
      if (!bone.visible) continue;
      for (const cube of bone.cubes) {
        if (!cube.visible || !this.visible(bone, cube) || (opt.filter && !opt.filter(bone, cube))) continue;
        const W = cubeWorld(mats, bone, cube), inv = M4.inv(W), lo = M4.pt(inv, o), ld = M4.dir(inv, d), box = cubeBox(cube);
        let t0 = -Infinity, t1 = Infinity, face = null, miss = false;
        for (let a = 0; a < 3 && !miss; a++) {
          if (Math.abs(ld[a]) < 1e-9) { if (lo[a] < box.min[a] - 1e-6 || lo[a] > box.max[a] + 1e-6) miss = true; continue; }
          let ta = (box.min[a] - lo[a]) / ld[a], tb = (box.max[a] - lo[a]) / ld[a], fa = AXIS_FACE[a][0], fb = AXIS_FACE[a][1];
          if (ta > tb) { [ta, tb] = [tb, ta]; [fa, fb] = [fb, fa]; }
          if (ta > t0) { t0 = ta; face = fa; }
          if (tb < t1) t1 = tb;
          if (t0 > t1 + 1e-6) miss = true;
        }
        if (miss || t0 < 0 || !face) continue;
        const pt = V3.add(lo, V3.scale(ld, t0)), [s, t] = faceST(face, box, pt), r = faceRegions(cube)[face];
        if (!r || !r.w || !r.h) continue;
        const [px, py] = regionPixel(r, s, t, k);
        hits.push({ bone, cube, face, s, t, px, py, dist: t0, region: r });
      }
    }
    hits.sort((a, b) => a.dist - b.dist);
    for (const hh of hits) {
      if (opt.skipTransparent) { const c = getPx(p.tex, hh.px, hh.py); if (!c || c[3] < 128) continue; }
      return hh;
    }
    return null;
  }
  // 左右反対側の同じ場所（左右対称にぬる）
  mirrorHit(hit) {
    const p = this.p, rest = boneMatrices(p, null);
    const W = cubeWorld(rest, hit.bone, hit.cube), box = cubeBox(hit.cube);
    const P = M4.pt(W, facePoint(hit.face, box, hit.s, hit.t)), n = V3.norm(M4.dir(W, faceBasis(hit.face, box).n));
    const Pm = [-P[0], P[1], P[2]], nm = [-n[0], n[1], n[2]];
    let best = null;
    for (const bone of p.bones) for (const cube of bone.cubes) {
      if (!cube.visible) continue;
      const W2 = cubeWorld(rest, bone, cube), lp = M4.pt(M4.inv(W2), Pm), b2 = cubeBox(cube), R = faceRegions(cube);
      for (const f of FACES) {
        const fb = faceBasis(f, b2);
        if (V3.dot(V3.norm(M4.dir(W2, fb.n)), nm) < 0.9) continue;
        const dist = Math.abs(V3.dot(V3.sub(lp, fb.tl), fb.n)); if (dist > 0.03) continue;
        const [s, t] = faceST(f, b2, lp); if (s < -0.001 || s > 1.001 || t < -0.001 || t > 1.001) continue;
        const r = R[f]; if (!r || !r.w || !r.h) continue;
        const score = (!!cube.overlay === !!hit.cube.overlay ? 0 : 1) + dist;
        if (!best || score < best.score) best = { bone, cube, face: f, s, t, region: r, score };
      }
    }
    if (best) { const [px, py] = regionPixel(best.region, best.s, best.t, texScale(p)); best.px = px; best.py = py; }
    return best;
  }
}

function boxLines(out, W, b, col) {
  const c = [];
  for (let i = 0; i < 8; i++) c.push(M4.pt(W, [i & 1 ? b.max[0] : b.min[0], i & 2 ? b.max[1] : b.min[1], i & 4 ? b.max[2] : b.min[2]]));
  for (const [a, e] of [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]) out.push(...c[a], ...col, ...c[e], ...col);
}
function cubeTris(out, c, s, col) {
  const v = (x, y, z) => [c[0] + x * s, c[1] + y * s, c[2] + z * s];
  const q = (a, b, cc, d) => out.push(...a, ...col, ...b, ...col, ...cc, ...col, ...a, ...col, ...cc, ...col, ...d, ...col);
  q(v(-1, -1, 1), v(1, -1, 1), v(1, 1, 1), v(-1, 1, 1)); q(v(-1, -1, -1), v(-1, 1, -1), v(1, 1, -1), v(1, -1, -1));
  q(v(-1, 1, -1), v(-1, 1, 1), v(1, 1, 1), v(1, 1, -1)); q(v(-1, -1, -1), v(1, -1, -1), v(1, -1, 1), v(-1, -1, 1));
  q(v(1, -1, -1), v(1, 1, -1), v(1, 1, 1), v(1, -1, 1)); q(v(-1, -1, -1), v(-1, -1, 1), v(-1, 1, 1), v(-1, 1, -1));
}
function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  let t = l2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0; t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}
