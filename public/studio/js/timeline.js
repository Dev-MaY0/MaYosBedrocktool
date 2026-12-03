// =====================================================================
//  BE スタジオ … アニメのタイムライン（再生・キーをドラッグ）
//  制作: MaYo (mayo01297)  二次配布禁止
// =====================================================================
import { S, A, on, emit, pushUndo, select, curAnim } from "./state.js";
import { h, $, r4 } from "./util.js";
import { orderedBones } from "./model.js";
import { CH, animTime, evalAnim, setKey, trackOf } from "./anim.js";
import { toast } from "./ui.js";

const COL = { rot: "#ff9f43", pos: "#48a7ff", scl: "#5fd38d" };
let el, track, head, timeLbl, playBtn, rowsBox;

export function buildTimeline() {
  el = $("#timeline"); el.innerHTML = "";
  const a = curAnim();
  playBtn = h("button", { type: "button", class: "tb play", "data-hint": "再生・一時停止（スペース）", onclick: () => A.togglePlay() }, S.anim.playing ? "⏸" : "▶");
  timeLbl = h("span", { class: "tlt" }, "");
  el.append(h("div", { class: "tl-bar" },
    playBtn,
    h("button", { type: "button", class: "tb", "data-hint": "最初にもどる", onclick: () => { S.anim.time = 0; tickTimeline(); emit("animtime"); } }, "⏮"),
    timeLbl,
    h("label", { class: "selw sm" }, h("span", null, "速さ"), h("select", { onchange: (e) => { S.anim.speed = +e.target.value; } }, [0.25, 0.5, 1, 2].map((v) => h("option", { value: v, selected: v === S.anim.speed || null }, "×" + v)))),
    h("button", { type: "button", class: "tb", "data-hint": "えらんでいるボーンの、いまのポーズをキーにする", onclick: keyNow }, "◆ キーを打つ"),
    h("span", { class: "tl-legend" }, h("i", { style: { background: COL.rot } }), "回転", h("i", { style: { background: COL.pos } }), "位置", h("i", { style: { background: COL.scl } }), "大きさ"),
  ));
  if (!a) { el.append(h("div", { class: "tl-empty" }, "左の「ワンクリックで作る」か「＋ 新しく」でアニメを作りましょう。")); return; }
  rowsBox = h("div", { class: "tl-rows" });
  track = h("div", { class: "tl-track" });
  head = h("div", { class: "tl-head" });
  const ruler = h("div", { class: "tl-ruler" });
  const L = a.length;
  const step = L > 6 ? 1 : L > 2 ? 0.5 : 0.1;
  for (let t = 0; t <= L + 1e-6; t += step) ruler.appendChild(h("span", { class: "tk" + (Math.abs(t - Math.round(t)) < 1e-6 ? " big" : ""), style: { left: (t / L) * 100 + "%" } }, Math.abs(t - Math.round(t)) < 1e-6 || step >= 0.5 ? r4(t) + "s" : ""));
  track.append(ruler, rowsBox, head);
  el.append(h("div", { class: "tl-body" }, track));
  drawRows();
  // 時間をドラッグで動かす
  const toT = (e) => { const r = rowsBox.getBoundingClientRect(), nw = nameW(); return Math.max(0, Math.min(L, ((e.clientX - r.left - nw) / Math.max(1, r.width - nw)) * L)); };
  ruler.addEventListener("pointerdown", (e) => { ruler.setPointerCapture(e.pointerId); scrub(toT(e)); const mv = (ev) => scrub(toT(ev)); ruler.addEventListener("pointermove", mv); ruler.addEventListener("pointerup", () => ruler.removeEventListener("pointermove", mv), { once: true }); });
  tickTimeline();
}
function scrub(t) { S.anim.playing = false; S.anim.time = Math.round(t * 20) / 20; playBtn && (playBtn.textContent = "▶"); tickTimeline(); emit("animtime"); A.redraw(); }
function drawRows() {
  const a = curAnim(); if (!a || !rowsBox) return;
  rowsBox.innerHTML = "";
  const L = a.length;
  const bones = orderedBones(S.p).filter((b) => !(b.cubes.length && b.cubes.every((c) => c.overlay)));
  for (const b of bones) {
    const tr = a.tracks[b.id], keys = h("div", { class: "tl-keys" });
    const rowEl = h("div", { class: "tl-row" + (S.sel.bone === b.id ? " sel" : "") + (tr ? " has" : "") },
      h("button", { type: "button", class: "tl-name", style: { paddingLeft: 6 + (b._depth || 0) * 10 + "px" }, onclick: () => select(b, null) }, b.name), keys);
    keys.addEventListener("pointerdown", (e) => {
      if (e.target !== keys) return;
      select(b, null);
      const r = keys.getBoundingClientRect(); scrub(((e.clientX - r.left) / r.width) * L);
    });
    keys.addEventListener("dblclick", (e) => {
      if (e.target !== keys) return;
      const r = keys.getBoundingClientRect(), t = Math.round((((e.clientX - r.left) / r.width) * L) * 20) / 20;
      pushUndo(); const ps = evalAnim(a, t).get(b.id); setKey(a, b.id, "rot", t, ps ? ps.rot : [0, 0, 0]); emit("anim");
    });
    if (tr) {
      CH.forEach((ch, ci) => tr[ch].forEach((k) => {
        const sel = S.anim.key && S.anim.key.bone === b.id && S.anim.key.ch === ch && Math.abs(S.anim.key.t - k.t) < 0.005;
        const d = h("span", { class: "kf" + (sel ? " sel" : ""), title: `${ch === "rot" ? "回転" : ch === "pos" ? "位置" : "大きさ"} ${r4(k.t)}秒`, style: { left: (k.t / L) * 100 + "%", top: 4 + ci * 7 + "px", background: COL[ch] } });
        d.addEventListener("pointerdown", (e) => {
          e.stopPropagation(); d.setPointerCapture(e.pointerId);
          select(b, null);
          S.anim.key = { bone: b.id, ch, t: k.t }; S.anim.time = k.t; S.anim.playing = false;
          emit("keysel"); tickTimeline(); emit("animtime");
          const r = keys.getBoundingClientRect(); let moved = false, pushed = false;
          const mv = (ev) => {
            const t = Math.max(0, Math.min(L, Math.round((((ev.clientX - r.left) / r.width) * L) * 20) / 20));
            if (Math.abs(t - k.t) < 1e-6) return;
            if (!pushed) { pushUndo(); pushed = true; }
            if (tr[ch].some((o) => o !== k && Math.abs(o.t - t) < 0.005)) return;
            k.t = t; moved = true; S.anim.key.t = t; S.anim.time = t;
            d.style.left = (t / L) * 100 + "%"; tickTimeline(); A.redraw();
          };
          d.addEventListener("pointermove", mv);
          d.addEventListener("pointerup", () => { d.removeEventListener("pointermove", mv); if (moved) { tr[ch].sort((x, y) => x.t - y.t); emit("anim"); } }, { once: true });
        });
        keys.appendChild(d);
      }));
    }
    rowsBox.appendChild(rowEl);
  }
}
export function tickTimeline() {
  const a = curAnim(); if (!a || !head) return;
  const t = animTime(a, S.anim.time), nw = nameW();
  const r = rowsBox.getBoundingClientRect(), w = Math.max(1, r.width - nw);
  head.style.left = nw + (t / a.length) * w + "px";
  timeLbl.textContent = `${t.toFixed(2)} / ${r4(a.length)} 秒`;
  if (S.anim.playing) { if (!tickTimeline._n || ++tickTimeline._n % 6 === 0) emit("animtime"); tickTimeline._n = tickTimeline._n || 1; }
}
function nameW() { const n = rowsBox && rowsBox.querySelector(".tl-name"); return (n && n.offsetWidth) || 130; }
function keyNow() {
  const a = curAnim(), b = S.sel.bone && S.p.bones.find((x) => x.id === S.sel.bone);
  if (!a || !b) { toast("先にボーンをえらんでください"); return; }
  pushUndo();
  const t = animTime(a, S.anim.time), ps = evalAnim(a, t).get(b.id) || { rot: [0, 0, 0], pos: [0, 0, 0], scl: [1, 1, 1] };
  setKey(a, b.id, "rot", t, ps.rot);
  const tr = trackOf(a, b.id);
  if (tr.pos.length) setKey(a, b.id, "pos", t, ps.pos);
  if (tr.scl.length) setKey(a, b.id, "scl", t, ps.scl);
  emit("anim"); toast("キーを打ちました");
}
A.togglePlay = () => {
  const a = curAnim(); if (!a) return;
  if (!S.anim.playing && a.loop !== "loop" && S.anim.time >= a.length - 1e-3) S.anim.time = 0;
  S.anim.playing = !S.anim.playing;
  if (playBtn) playBtn.textContent = S.anim.playing ? "⏸" : "▶";
  A.redraw();
};
on("anim", () => { if (S.mode === "anim") buildTimeline(); });
on("select", () => { if (S.mode === "anim") drawRows(); });
on("keysel", () => drawRows());
on("playstate", () => { if (playBtn) playBtn.textContent = S.anim.playing ? "⏸" : "▶"; });
new ResizeObserver(() => tickTimeline()).observe(document.getElementById("timeline"));
