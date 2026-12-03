// =====================================================================
//  BE スタジオ … アイコン（線だけのシンプルな SVG・24×24）
//  制作: MaYo (mayo01297)  二次配布禁止
// =====================================================================
const P = {
  folder: "M3 6.5h6l2 2h10v10.5H3z",
  undo: "M9 14 4 9l5-5|M4 9h10.5a5.5 5.5 0 0 1 0 11H11",
  redo: "M15 14l5-5-5-5|M20 9H9.5a5.5 5.5 0 0 0 0 11H13",
  check: "M4 12.5 9 17.5 20 6.5",
  checkCircle: "C12 12 9|M8 12.3l2.7 2.7L16.5 9",
  download: "M12 3.5v11|M7 10l5 5 5-5|M5 20h14",
  upload: "M12 15V4|M7 9l5-5 5 5|M5 20h14",
  help: "C12 12 9|M9.6 9.4a2.5 2.5 0 1 1 3.4 2.4c-.7.3-1 .8-1 1.5v.4|M12 17v.2",
  cube: "M12 3 20 7.5v9L12 21l-8-4.5v-9z|M4 7.5 12 12l8-4.5|M12 12v9",
  brush: "M14.5 4.5l5 5-7 7-5-5z|M7.5 11.5 4.7 14.3c-1.2 1.2-.6 4.5-.6 4.5s3.3.6 4.5-.6l2.9-2.7",
  film: "M3.5 5h17v14h-17z|M10 9l5 3-5 3z",
  pointer: "M5 3.5 18.5 11l-6 1.8-2.3 6.2z",
  pen: "M4 20l1-4.2L16.2 4.6l3.2 3.2L8.2 19z|M14 6.8l3.2 3.2",
  eraser: "M9 20h11|M4.5 14.5 13 6l5.5 5.5-7.5 7.5H8.5z|M9 10l5.5 5.5",
  bucket: "M5 11.5 12 4.5l7 7-7 7z|M5 11.5h14|M20 15.5s1.5 2 1.5 3a1.5 1.5 0 0 1-3 0c0-1 1.5-3 1.5-3z",
  picker: "M14 3.5l6.5 6.5|M17.3 6.7 8 16l-4 1.1L5.1 13l9.3-9.3",
  sparkle: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z|M18.5 16.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z",
  sun: "C12 12 4|M12 2.5v2.2|M12 19.3v2.2|M2.5 12h2.2|M19.3 12h2.2|M5.3 5.3l1.6 1.6|M17.1 17.1l1.6 1.6|M18.7 5.3l-1.6 1.6|M6.9 17.1l-1.6 1.6",
  moon: "M19.5 14.5A8 8 0 1 1 9.5 4.5a6.3 6.3 0 0 0 10 10z",
  gradient: "M4 4h16v16H4z|M4 15 15 4|M4 20 20 4|M9 20 20 9",
  line: "M5 19 19 5",
  square: "M5 5h14v14H5z",
  stamp: "M9 4h6v5l2.5 4H6.5L9 9z|M5 13h14v3.5H5z|M5 20h14",
  plus: "M12 5v14|M5 12h14",
  minus: "M5 12h14",
  x: "M6 6l12 12|M18 6 6 18",
  frame: "M4 9V4h5|M15 4h5v5|M20 15v5h-5|M9 20H4v-5",
  bone: "C6 6 2.4|C18 18 2.4|M7.7 7.7l8.6 8.6",
  shapes: "C8.5 15.5 4.5|M12 3.5h8.5V12H12z",
  trash: "M4.5 7h15|M9.5 7V4.5h5V7|M6.5 7l1 13h9l1-13",
  copy: "M8 8h11.5v11.5H8z|M16 8V4.5H4.5V16H8",
  mirror: "M12 3v18|M9 7 3.5 17H9z|M15 7l5.5 10H15z",
  target: "C12 12 7.5|C12 12 2|M12 2.5v3|M12 18.5v3|M2.5 12h3|M18.5 12h3",
  eye: "M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z|C12 12 3",
  eyeOff: "M3 3l18 18|M10.6 6.1A9.5 9.5 0 0 1 12 6c6 0 9.5 6 9.5 6a16 16 0 0 1-2.6 3.3|M6.6 7.1C4.1 8.8 2.5 12 2.5 12S6 18 12 18c1.7 0 3.2-.5 4.4-1.2",
  play: "M7 4.5v15l12.5-7.5z",
  pause: "M8 5v14|M16 5v14",
  rewind: "M19 5v14l-9.5-7z|M6 5v14",
  diamond: "M12 3.5 20.5 12 12 20.5 3.5 12z",
  grid: "M4 4h16v16H4z|M4 9.3h16|M4 14.7h16|M9.3 4v16|M14.7 4v16",
  image: "M3.5 5h17v14h-17z|C9 10 1.6|M3.5 17l5-5 4 4 3-3 5 5",
  wand: "M4 20 15.5 8.5|M14 6l3 3|M18 3v2.5|M21 6h-2.5|M19.3 9.3l-1.2-1.2",
  layers: "M12 4 21 9l-9 5-9-5z|M3 13.5l9 5 9-5",
  sliders: "M4 7h9|M17 7h3|C15 7 2|M4 17h3|M11 17h9|C9 17 2",
  smile: "C12 12 9|M8.5 14c.9 1.3 2.1 2 3.5 2s2.6-.7 3.5-2|M9 9.5v.5|M15 9.5v.5",
  contrast: "C12 12 9|M12 3v18a9 9 0 0 0 0-18z",
  swap: "M7 4 3.5 7.5 7 11|M3.5 7.5h13|M17 13l3.5 3.5L17 20|M20.5 16.5h-13",
  search: "C10.5 10.5 6.5|M15.5 15.5 20.5 20.5",
  user: "C12 8 4|M4.5 20.5c1-3.8 4-5.5 7.5-5.5s6.5 1.7 7.5 5.5",
  block: "M12 3 20 7.5v9L12 21l-8-4.5v-9z|M4 7.5 12 12l8-4.5|M12 12v9|M8 9.7v4.6|M16 9.7v4.6",
  move: "M12 3v18|M3 12h18|M9.5 5.5 12 3l2.5 2.5|M9.5 18.5 12 21l2.5-2.5|M5.5 9.5 3 12l2.5 2.5|M18.5 9.5 21 12l-2.5 2.5",
  resize: "M14 4h6v6|M20 4l-7 7|M10 20H4v-6|M4 20l7-7",
  rotate: "M20 12a8 8 0 1 1-2.4-5.7|M20 4v4.5h-4.5",
  texture: "M4 4h16v16H4z|M4 4h8v8H4z|M12 12h8v8h-8z",
  dice: "M4.5 4.5h15v15h-15z|C9 9 .9|C15 15 .9|C15 9 .9|C9 15 .9",
  home: "M4 11 12 4l8 7|M6 9.5V20h12V9.5",
  palette: "M12 3.5a8.5 8.5 0 1 0 0 17c1.2 0 1.6-.9 1.2-1.8-.5-1 .1-2.2 1.3-2.2h2.2a3.8 3.8 0 0 0 3.8-3.8c0-5-3.8-9.2-8.5-9.2z|C7.8 11 1|C10 7.5 1|C14.5 7.5 1",
  key: "C8 15 4|M11 12l8.5-8.5|M16 7l2.5 2.5|M18.5 4.5 21 7",
  chevron: "M9 6l6 6-6 6",
  chevronDown: "M6 9l6 6 6-6",
  more: "C5.5 12 1|C12 12 1|C18.5 12 1",
  zoomIn: "C10.5 10.5 6.5|M15.5 15.5 20.5 20.5|M10.5 8v5|M8 10.5h5",
  zoomOut: "C10.5 10.5 6.5|M15.5 15.5 20.5 20.5|M8 10.5h5",
  sheet: "M4 4h16v16H4z|M4 14h16",
  speed: "M12 20a8 8 0 1 1 8-8|M12 12l4.5-3",
  link: "M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1|M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1",
  pack: "M4 8.5 12 4l8 4.5v7L12 20l-8-4.5z|M4 8.5 12 13l8-4.5|M12 13v7|M8 6.2l8 4.5",
  cylinder: "M5 6.5c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3z|M5 6.5v11c0 1.7 3.1 3 7 3s7-1.3 7-3v-11",
};
const NS = "http://www.w3.org/2000/svg";
export function icon(name, size = 18) {
  const s = document.createElementNS(NS, "svg");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("width", size); s.setAttribute("height", size);
  s.setAttribute("fill", "none"); s.setAttribute("stroke", "currentColor"); s.setAttribute("stroke-width", "1.7");
  s.setAttribute("stroke-linecap", "round"); s.setAttribute("stroke-linejoin", "round"); s.setAttribute("aria-hidden", "true");
  s.classList.add("ic");
  for (const part of (P[name] || P.square).split("|")) {
    let el;
    if (part.startsWith("C")) { const [cx, cy, r] = part.slice(1).trim().split(/\s+/); el = document.createElementNS(NS, "circle"); el.setAttribute("cx", cx); el.setAttribute("cy", cy); el.setAttribute("r", r); }
    else { el = document.createElementNS(NS, "path"); el.setAttribute("d", part); }
    s.appendChild(el);
  }
  return s;
}
// data-icon="名前" が付いている要素に、アイコンを入れる
export function fillIcons(root = document) {
  for (const el of root.querySelectorAll("[data-icon]")) { if (!el.querySelector("svg.ic")) el.prepend(icon(el.dataset.icon, +el.dataset.size || 18)); }
}
