// =====================================================================
//  BE スタジオ … 画面の部品（小さな窓・お知らせ・数字の入力・スライダー・色）
//  制作: MaYo (mayo01297)  二次配布禁止
// =====================================================================
import { h, clamp, rgbToHex, hexToRgb } from "./util.js";
import { icon } from "./icons.js";

export function toast(msg, kind = "info", ms = 2600) {
  let box = document.getElementById("toasts");
  if (!box) { box = h("div", { id: "toasts", class: "toasts", "aria-live": "polite" }); document.body.appendChild(box); }
  const t = h("div", { class: "toast2 " + kind }, msg);
  box.appendChild(t);
  requestAnimationFrame(() => t.classList.add("show"));
  setTimeout(() => { t.classList.remove("show"); setTimeout(() => t.remove(), 300); }, ms);
}

// 小さな窓。buttons: [{label, primary, onClick(close) → false で閉じない}]
export function modal({ title, body, buttons = [{ label: "閉じる" }], wide = false, cls = "", onClose } = {}) {
  const dlg = h("dialog", { class: "st-dlg " + (wide ? "wide " : "") + cls });
  const close = (v) => { if (!dlg.open) return; dlg.close(); dlg.remove(); onClose && onClose(v); };
  const head = h("div", { class: "dlg-head" }, h("h2", null, title || ""), h("button", { class: "x", type: "button", "aria-label": "閉じる", title: "閉じる", onclick: () => close(null) }, icon("x", 16)));
  const foot = buttons.length ? h("div", { class: "dlg-foot" }, buttons.map((b) => h("button", { type: "button", class: b.primary ? "primary" : b.danger ? "danger" : "", onclick: async () => { const r = b.onClick ? await b.onClick(close) : undefined; if (r !== false) close(b.value ?? b.label); } }, b.label))) : null;
  dlg.append(head, h("div", { class: "dlg-body" }, body), foot || "");
  dlg.addEventListener("cancel", (e) => { e.preventDefault(); close(null); });
  dlg.addEventListener("click", (e) => { if (e.target === dlg) close(null); });
  document.body.appendChild(dlg);
  try { dlg.showModal(); } catch (e) { dlg.setAttribute("open", ""); }
  return { el: dlg, close };
}
export function confirmBox(msg, ok = "OK", danger = false) {
  return new Promise((res) => modal({ title: "確認", body: h("p", { class: "pre" }, msg), buttons: [{ label: "やめる", value: false, onClick: () => res(false) }, { label: ok, primary: !danger, danger, onClick: () => res(true) }], onClose: (v) => v == null && res(false) }));
}
export function promptBox(title, value = "", hint = "") {
  return new Promise((res) => {
    const inp = h("input", { type: "text", class: "field", value });
    const m = modal({ title, body: h("div", null, hint ? h("p", { class: "sub" }, hint) : null, inp), buttons: [{ label: "やめる", onClick: () => res(null) }, { label: "OK", primary: true, onClick: () => res(inp.value) }], onClose: (v) => v == null && res(null) });
    setTimeout(() => { inp.focus(); inp.select(); }, 30);
    inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { res(inp.value); m.close(true); } });
  });
}

// ---- 部品 ----
export function section(title, kids, opts = {}) {
  const d = h("details", { class: "sec", open: opts.closed ? null : true }, h("summary", null, h("span", { class: "st" }, title), opts.badge ? h("span", { class: "badge" }, opts.badge) : null, opts.tools ? h("span", { class: "stools", onclick: (e) => e.preventDefault() }, opts.tools) : null, icon("chevronDown", 14)), h("div", { class: "sec-in" }, kids));
  if (opts.id) d.id = opts.id;
  return d;
}
export function btn(label, onClick, o = {}) {
  return h("button", { type: "button", class: "b " + (o.cls || "") + (label ? "" : " only"), "data-hint": o.hint || null, title: o.title || o.hint || null, "aria-label": label ? null : o.hint || o.title || null, disabled: o.disabled || null, onclick: onClick }, o.icon ? icon(o.icon, o.size || 16) : null, label ? h("span", null, label) : null);
}
// アイコンだけのボタン（説明はマウスをのせると出る）
export function ibtn(name, hint, onClick, cls = "") {
  return h("button", { type: "button", class: "ib " + cls, title: hint, "aria-label": hint, "data-hint": hint, onclick: onClick }, icon(name, 17));
}
export const row = (...k) => h("div", { class: "row" }, ...k);
export const grid = (...k) => h("div", { class: "grid2" }, ...k);

// 数字の入力：ラベルを左右にドラッグすると増減、矢印ボタンつき
export function numField({ label, value, step = 1, min = -1e6, max = 1e6, onInput, onCommit, hint, digits = 3, width }) {
  const inp = h("input", { type: "text", inputmode: "decimal", class: "num", value: fmt(value, digits), "aria-label": label });
  if (width) inp.style.width = width;
  const set = (v, commit) => { v = clamp(Math.round(v / step) * step, min, max); v = Math.round(v * 1e4) / 1e4; inp.value = fmt(v, digits); onInput && onInput(v); if (commit) onCommit && onCommit(v); };
  inp.addEventListener("change", () => { const v = parseFloat(inp.value.replace(",", ".")); if (!isNaN(v)) set(v, true); else inp.value = fmt(value, digits); });
  inp.addEventListener("keydown", (e) => {
    if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); const v = parseFloat(inp.value) || 0; set(v + (e.key === "ArrowUp" ? 1 : -1) * step * (e.shiftKey ? 10 : 1), true); }
    if (e.key === "Enter") inp.blur();
  });
  const lab = h("span", { class: "nlab", title: "左右にドラッグで増減" }, label);
  let drag = null;
  lab.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, v: parseFloat(inp.value) || 0 }; lab.setPointerCapture(e.pointerId); e.preventDefault(); });
  lab.addEventListener("pointermove", (e) => { if (!drag) return; const d = Math.round((e.clientX - drag.x) / 6); set(drag.v + d * step, false); });
  lab.addEventListener("pointerup", () => { if (drag) { drag = null; onCommit && onCommit(parseFloat(inp.value)); } });
  const mk = (s, d) => h("button", { type: "button", class: "nb", tabindex: -1, "aria-label": label + (d > 0 ? " を増やす" : " を減らす"), onclick: () => set((parseFloat(inp.value) || 0) + d * step, true) }, s);
  const el = h("label", { class: "nf", "data-hint": hint || null }, lab, mk("−", -1), inp, mk("+", 1));
  el.setValue = (v) => { if (document.activeElement !== inp) inp.value = fmt(v, digits); };
  return el;
}
const fmt = (v, d) => (typeof v === "number" ? String(Math.round(v * 10 ** d) / 10 ** d) : String(v ?? ""));
export function vec3Field(label, vals, o) {
  const fs = ["X", "Y", "Z"].map((ax, i) => numField({ label: ax, value: vals[i], step: o.step || 1, min: o.min, max: o.max, onInput: (v) => o.onInput && o.onInput(i, v), onCommit: (v) => o.onCommit && o.onCommit(i, v), hint: o.hint }));
  const el = h("div", { class: "v3", "data-hint": o.hint || null }, h("div", { class: "v3lab" }, label), h("div", { class: "v3row" }, fs));
  el.setValue = (v) => fs.forEach((f, i) => f.setValue(v[i]));
  return el;
}
export function slider({ label, value, min, max, step = 1, onInput, onCommit, hint, unit = "" }) {
  const out = h("span", { class: "sv" }, fmt(value, 2) + unit);
  const inp = h("input", { type: "range", min, max, step, value });
  inp.addEventListener("input", () => { out.textContent = fmt(+inp.value, 2) + unit; onInput && onInput(+inp.value); });
  inp.addEventListener("change", () => onCommit && onCommit(+inp.value));
  const el = h("label", { class: "sl", "data-hint": hint || null }, h("span", { class: "sll" }, label), inp, out);
  el.setValue = (v) => { inp.value = v; out.textContent = fmt(+v, 2) + unit; };
  return el;
}
export function select(label, options, value, onChange, hint) {
  const s = h("select", { onchange: () => onChange(s.value) }, options.map(([v, t]) => h("option", { value: v, selected: v === value || null }, t)));
  return h("label", { class: "selw", "data-hint": hint || null }, label ? h("span", null, label) : null, s);
}
export function check(label, value, onChange, hint) {
  const c = h("input", { type: "checkbox", checked: !!value, onchange: () => onChange(c.checked) });
  return h("label", { class: "chk", "data-hint": hint || null }, c, h("span", null, label));
}
export function colorInput(hex, onChange) {
  const c = h("input", { type: "color", value: hex.slice(0, 7) });
  c.addEventListener("input", () => onChange(c.value));
  return c;
}
export function chips(options, value, onChange, cls = "") {
  const box = h("div", { class: "chips2 " + cls });
  const draw = (v) => { box.innerHTML = ""; for (const [val, label] of options) box.appendChild(h("button", { type: "button", class: "chip2" + (val === v ? " on" : ""), onclick: () => { onChange(val); draw(val); } }, label)); };
  draw(value);
  return box;
}
export function swatches(colors, value, onPick) {
  return h("div", { class: "sw" }, colors.map((c) => h("button", { type: "button", class: "swc" + (c.toLowerCase() === String(value).toLowerCase() ? " on" : ""), style: { background: c }, title: c, "aria-label": c, onclick: (e) => { e.currentTarget.parentNode.querySelectorAll(".on").forEach((x) => x.classList.remove("on")); e.currentTarget.classList.add("on"); onPick(c); } })));
}
export { rgbToHex, hexToRgb };

// ---- ヒントバー（マウスをのせた部品の説明を下に出す） ----
export function setupHints(bar) {
  const def = bar.textContent;
  document.addEventListener("pointerover", (e) => {
    const t = e.target.closest && e.target.closest("[data-hint]");
    bar.textContent = t ? t.getAttribute("data-hint") : bar.dataset.def || def;
  });
}
