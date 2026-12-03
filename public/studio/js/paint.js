// =====================================================================
//  BE スタジオ … ペイント（ペン・バケツ・ノイズ…）と 2D の絵の画面
//  制作: MaYo (mayo01297)  二次配布禁止
// =====================================================================
import { FACES, FACE_JP, faceRegions, regionRect, getPx, setPx, inRect, allCubes, texScale } from "./model.js";
import { shade, mixRgb, clamp } from "./util.js";

export const TOOLS = [
  { id: "select", name: "えらぶ", icon: "pointer", key: "v", hint: "パーツをえらぶ" },
  { id: "pen", name: "ペン", icon: "pen", key: "b", hint: "ぬる" },
  { id: "eraser", name: "消しゴム", icon: "eraser", key: "e", hint: "透明にする" },
  { id: "fill", name: "バケツ", icon: "bucket", key: "g", hint: "同じ色をまとめてぬる" },
  { id: "picker", name: "スポイト", icon: "picker", key: "i", hint: "色をひろう（Alt + クリックでも）" },
  { id: "noise", name: "ノイズ", icon: "sparkle", key: "n", hint: "少しずつちがう色でぬる" },
  { id: "lighten", name: "明るく", icon: "sun", key: "l", hint: "なぞったところを明るく" },
  { id: "darken", name: "暗く", icon: "moon", key: "d", hint: "なぞったところを暗く" },
  { id: "gradient", name: "グラデ", icon: "gradient", key: "r", hint: "面を 2 つの色のグラデにする" },
  { id: "stamp", name: "スタンプ", icon: "stamp", key: "t", hint: "面をクリックしてテクスチャをはる" },
  { id: "line", name: "直線", icon: "line", key: "u", only2d: true, hint: "直線（2D）" },
  { id: "rect", name: "四角", icon: "square", key: "m", only2d: true, hint: "四角（2D）" },
];

export class Painter {
  constructor() {
    this.tool = "pen"; this.size = 1; this.color = [255, 122, 24, 255]; this.color2 = [70, 40, 30, 255];
    this.mirror = false; this.faceOnly = true; this.noise = 0.12; this.strength = 0.1; this.fillMode = "flood"; this.set = null;
  }
  begin() { this.set = new Set(); }
  end() { this.set = null; }
  get paints() { return ["pen", "eraser", "noise", "lighten", "darken"].includes(this.tool); }
  dab(t, x, y, clip) {
    const r = this.size, off = Math.floor((r - 1) / 2);
    for (let j = 0; j < r; j++) for (let i = 0; i < r; i++) {
      const px = x - off + i, py = y - off + j;
      if (r > 2 && (i === 0 || i === r - 1) && (j === 0 || j === r - 1)) continue;   // 角を落として丸っぽく
      if (clip && !inRect(clip, px, py)) continue;
      this.pixel(t, px, py);
    }
  }
  pixel(t, x, y) {
    if (x < 0 || y < 0 || x >= t.w || y >= t.h) return;
    const key = y * t.w + x;
    if (this.set && this.tool !== "pen" && this.tool !== "eraser") { if (this.set.has(key)) return; this.set.add(key); }
    const c = getPx(t, x, y);
    switch (this.tool) {
      case "pen": case "line": case "rect": setPx(t, x, y, this.color); break;
      case "eraser": setPx(t, x, y, [0, 0, 0, 0]); break;
      case "noise": { const o = shade(this.color, (Math.random() - 0.5) * 2 * this.noise); o[3] = this.color[3]; setPx(t, x, y, o); break; }
      case "lighten": if (c[3]) setPx(t, x, y, shade(c, this.strength)); break;
      case "darken": if (c[3]) setPx(t, x, y, shade(c, -this.strength)); break;
    }
  }
  line(t, x0, y0, x1, y1, clip) {
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy, n = 0;
    for (;;) {
      this.dab(t, x0, y0, clip);
      if ((x0 === x1 && y0 === y1) || n++ > 4096) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  rect(t, x0, y0, x1, y1) {
    const a = Math.min(x0, x1), b = Math.max(x0, x1), c = Math.min(y0, y1), d = Math.max(y0, y1);
    for (let y = c; y <= d; y++) for (let x = a; x <= b; x++) setPx(t, x, y, this.color);
  }
  fill(t, x, y, clip) {
    const q = clip || { x: 0, y: 0, w: t.w, h: t.h }, target = getPx(t, x, y);
    if (!target || !inRect(q, x, y)) return;
    const col = this.color, same = (c) => c[0] === target[0] && c[1] === target[1] && c[2] === target[2] && c[3] === target[3];
    if (same(col)) return;
    const st = [[x, y]], seen = new Uint8Array(t.w * t.h);
    while (st.length) {
      const [cx, cy] = st.pop();
      if (!inRect(q, cx, cy)) continue;
      const k = cy * t.w + cx; if (seen[k]) continue; seen[k] = 1;
      if (!same(getPx(t, cx, cy))) continue;
      setPx(t, cx, cy, col);
      st.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
    }
  }
  solid(t, q) { for (let y = q.y; y < q.y + q.h; y++) for (let x = q.x; x < q.x + q.w; x++) setPx(t, x, y, this.color); }
  gradient(t, q) {
    for (let y = 0; y < q.h; y++) {
      const c = mixRgb(this.color, this.color2, q.h > 1 ? y / (q.h - 1) : 0);
      for (let x = 0; x < q.w; x++) setPx(t, q.x + x, q.y + y, c);
    }
  }
}

// ---------------------------------------------------------------- 2D の絵の画面
export class TextureView {
  constructor(canvas, hooks) {
    this.cv = canvas; this.ctx = canvas.getContext("2d"); this.hooks = hooks;
    this.zoom = 6; this.ox = 8; this.oy = 8; this.showUV = true; this.showGrid = true;
    this.p = null; this.hover = null; this.mirrorPx = null; this.preview = null; this.selCube = null; this.filter = null; this.fitted = false;
    this.ptrs = new Map(); this.pinch = null; this.space = false;
    this.check = this.makeCheck();
    canvas.addEventListener("pointerdown", (e) => this.down(e));
    canvas.addEventListener("pointermove", (e) => this.move(e));
    canvas.addEventListener("pointerup", (e) => this.up(e));
    canvas.addEventListener("pointercancel", (e) => this.up(e));
    canvas.addEventListener("pointerleave", () => { this.hover = null; this.hooks.hover && this.hooks.hover(null); this.draw(); });
    canvas.addEventListener("wheel", (e) => { e.preventDefault(); const r = canvas.getBoundingClientRect(); this.zoomAt(e.clientX - r.left, e.clientY - r.top, e.deltaY < 0 ? 1.2 : 1 / 1.2); }, { passive: false });
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    window.addEventListener("keydown", (e) => { if (e.code === "Space" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) this.space = true; });
    window.addEventListener("keyup", (e) => { if (e.code === "Space") this.space = false; });
  }
  makeCheck() {
    const c = document.createElement("canvas"); c.width = c.height = 16; const x = c.getContext("2d");
    x.fillStyle = "#2a2d33"; x.fillRect(0, 0, 16, 16); x.fillStyle = "#33373e"; x.fillRect(0, 0, 8, 8); x.fillRect(8, 8, 8, 8);
    return c;
  }
  setProject(p) { this.p = p; this.fitted = false; this.draw(); }
  fit() {
    if (!this.p) return;
    const w = this.cv.clientWidth, hh = this.cv.clientHeight; if (!w || !hh) return;
    const t = this.p.tex;
    this.zoom = clamp(Math.min((w - 16) / t.w, (hh - 16) / t.h), 0.5, 48);
    if (this.zoom > 2) this.zoom = Math.floor(this.zoom);
    this.ox = Math.round((w - t.w * this.zoom) / 2); this.oy = Math.round((hh - t.h * this.zoom) / 2);
    this.fitted = true; this.draw();
  }
  zoomAt(mx, my, f) {
    const nz = clamp(this.zoom * f, 0.5, 64);
    this.ox = mx - ((mx - this.ox) * nz) / this.zoom; this.oy = my - ((my - this.oy) * nz) / this.zoom; this.zoom = nz; this.draw();
  }
  toPx(mx, my) { return [Math.floor((mx - this.ox) / this.zoom), Math.floor((my - this.oy) / this.zoom)]; }
  pos(e) { const r = this.cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  down(e) {
    try { this.cv.setPointerCapture(e.pointerId); } catch (er) { /* 取れなくても続ける */ }
    const [mx, my] = this.pos(e);
    this.ptrs.set(e.pointerId, [mx, my]);
    if (this.ptrs.size === 2) {   // 2 本指 → 拡大・移動
      if (this.painting) { this.hooks.end && this.hooks.end(true); this.painting = false; }
      const [a, b] = [...this.ptrs.values()];
      this.pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), cx: (a[0] + b[0]) / 2, cy: (a[1] + b[1]) / 2 };
      return;
    }
    if (e.button === 1 || e.button === 2 || this.space) { this.panning = [mx, my]; return; }
    if (e.button !== 0) return;
    const [px, py] = this.toPx(mx, my);
    this.painting = true;
    this.hooks.start && this.hooks.start(px, py, e);
  }
  move(e) {
    const [mx, my] = this.pos(e);
    if (this.ptrs.has(e.pointerId)) this.ptrs.set(e.pointerId, [mx, my]);
    if (this.pinch && this.ptrs.size === 2) {
      const [a, b] = [...this.ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2;
      this.ox += cx - this.pinch.cx; this.oy += cy - this.pinch.cy;
      this.zoomAt(cx, cy, d / (this.pinch.d || d));
      this.pinch = { d, cx, cy }; return;
    }
    if (this.panning) { this.ox += mx - this.panning[0]; this.oy += my - this.panning[1]; this.panning = [mx, my]; this.draw(); return; }
    const [px, py] = this.toPx(mx, my);
    if (!this.hover || this.hover[0] !== px || this.hover[1] !== py) {
      this.hover = [px, py];
      this.hooks.hover && this.hooks.hover(px, py);
      if (this.painting) this.hooks.drag && this.hooks.drag(px, py, e);
      this.draw();
    }
  }
  up(e) {
    this.ptrs.delete(e.pointerId);
    if (this.ptrs.size < 2) this.pinch = null;
    if (this.panning) { this.panning = null; return; }
    if (this.painting) { this.painting = false; this.hooks.end && this.hooks.end(false); }
  }
  draw() {
    const cv = this.cv, ctx = this.ctx, dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = cv.clientWidth, hh = cv.clientHeight;
    if (!w || !hh) return;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(hh * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(hh * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#14161a"; ctx.fillRect(0, 0, w, hh);
    const p = this.p; if (!p) return;
    if (!this.fitted) this.fit();
    const t = p.tex, Z = this.zoom, X = this.ox, Y = this.oy;
    ctx.save(); ctx.beginPath(); ctx.rect(X, Y, t.w * Z, t.h * Z); ctx.clip();
    ctx.fillStyle = ctx.createPattern(this.check, "repeat"); ctx.fillRect(X, Y, t.w * Z, t.h * Z);
    ctx.imageSmoothingEnabled = false; ctx.drawImage(t.canvas, X, Y, t.w * Z, t.h * Z);
    if (this.showGrid && Z >= 7) {
      ctx.strokeStyle = "rgba(255,255,255,.07)"; ctx.lineWidth = 1; ctx.beginPath();
      for (let x = 0; x <= t.w; x++) { ctx.moveTo(Math.round(X + x * Z) + 0.5, Y); ctx.lineTo(Math.round(X + x * Z) + 0.5, Y + t.h * Z); }
      for (let y = 0; y <= t.h; y++) { ctx.moveTo(X, Math.round(Y + y * Z) + 0.5); ctx.lineTo(X + t.w * Z, Math.round(Y + y * Z) + 0.5); }
      ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = "rgba(255,255,255,.25)"; ctx.strokeRect(X - 0.5, Y - 0.5, t.w * Z + 1, t.h * Z + 1);
    // UV の四角（どこが、どのパーツのどの面か）
    if (this.showUV) {
      const k = texScale(p);
      ctx.font = "600 10px system-ui, sans-serif"; ctx.textBaseline = "top";
      for (const { bone, cube } of allCubes(p)) {
        if (!cube.visible || (this.filter && !this.filter(bone, cube))) continue;
        const sel = this.selCube && this.selCube === cube.id, R = faceRegions(cube);
        for (const f of FACES) {
          const r = R[f]; if (!r || !r.w || !r.h) continue;
          const q = regionRect(r, k), rx = X + q.x * Z, ry = Y + q.y * Z, rw = q.w * Z, rh = q.h * Z;
          if (sel) { ctx.fillStyle = "rgba(255,138,31,.12)"; ctx.fillRect(rx, ry, rw, rh); }
          ctx.strokeStyle = sel ? "rgba(255,150,40,.95)" : "rgba(255,255,255,.22)"; ctx.lineWidth = sel ? 1.5 : 1;
          ctx.strokeRect(Math.round(rx) + 0.5, Math.round(ry) + 0.5, Math.round(rw) - 1, Math.round(rh) - 1);
          if (rw >= 26 && rh >= 14 && (sel || Z >= 8)) { ctx.fillStyle = sel ? "rgba(255,200,140,.95)" : "rgba(255,255,255,.45)"; ctx.fillText(FACE_JP[f], rx + 3, ry + 2); }
        }
      }
    }
    const box = (x, y, c, wpx = 1, hpx = 1) => { ctx.strokeStyle = c; ctx.lineWidth = 1.5; ctx.strokeRect(X + x * Z + 0.75, Y + y * Z + 0.75, wpx * Z - 1.5, hpx * Z - 1.5); };
    if (this.preview) { ctx.fillStyle = "rgba(255,255,255,.35)"; for (const [x, y] of this.preview) ctx.fillRect(X + x * Z, Y + y * Z, Z, Z); }
    if (this.hover && this.hover[0] >= 0 && this.hover[1] >= 0 && this.hover[0] < t.w && this.hover[1] < t.h) {
      const s = this.brush || 1, off = Math.floor((s - 1) / 2);
      box(this.hover[0] - off, this.hover[1] - off, "rgba(0,0,0,.6)", s, s); box(this.hover[0] - off, this.hover[1] - off, "#fff", s, s);
    }
    if (this.mirrorPx) box(this.mirrorPx[0], this.mirrorPx[1], "#5fd3ff");
    if (this.ext) box(this.ext[0], this.ext[1], "#ffd28a");
  }
}
