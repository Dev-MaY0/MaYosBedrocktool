// =====================================================================
//  仮面部鯖の管理者用ページ（server.m-ayosaba.com/admin）のテスト：ログイン・お知らせ・宣伝・管理者・サーバーとのやりとり
//
//  使い方（このフォルダで）:  npm install && node test/mcadmin.test.mjs
//  workerd（Cloudflare Workers と同じ実行環境）を直接動かします。時間のかかる所（15 分で流さない）は、src/mcadmin.js を直接よんで確かめます
//  制作: MaYo (mayo01297)  二次配布禁止
// =====================================================================
import fs from "node:fs";
import os from "node:os";
import net from "node:net";
import http from "node:http";
import path from "node:path";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const WORKERD = require("workerd").default;
const PORT = 8751;
const SERVER_KEY = "test-server-key-0123456789";
const MARK = "ADMIN-PAGE-BODY-MARKER";
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fail = 0;
const check = (c, m) => { console.log((c ? "  ok  " : "  NG  ") + m); if (!c) fail++; };

// ---- まず src/mcadmin.js を直接（時間を進めるテスト）----
console.log("お知らせの期限・宣伝の版（src/mcadmin.js を直接）");
{
  const A = await import(pathToFileURL(path.join(ROOT, "src", "mcadmin.js")).href);
  const mem = new Map();
  const storage = {
    async get(k) { return mem.has(k) ? structuredClone(mem.get(k)) : undefined; },
    async put(k, v) { if (typeof k === "object") { for (const [a, b] of Object.entries(k)) mem.set(a, structuredClone(b)); } else mem.set(k, structuredClone(v)); },
    async delete(k) { for (const x of [].concat(k)) mem.delete(x); },
    async list({ prefix }) { return new Map([...mem].filter(([k]) => k.startsWith(prefix))); },
  };
  const t0 = 1_800_000_000_000;
  const s = await A.adminRoom(storage, "setup", { ip: "x", keyOk: true, body: { name: "MaYo", password: "password123" } }, t0);
  check(s.status === 200 && /^[0-9a-f]{64}$/.test(s.session), "合言葉が合えばオーナーができて、入室の印が返る");
  const n = await A.adminRoom(storage, "send", { token: s.session, body: { kind: "restart", text: "1 分後に再起動" } }, t0);
  check(n.status === 200 && n.data.notice.status === "wait", "お知らせは「待っている」で入る");
  const p1 = await A.adminOnPush(storage, { done: [], adsVer: 0 }, t0 + 5000);
  check(p1.notices.length === 1 && p1.notices[0].age === 5000 && p1.notices[0].label === "再起動", "サーバーには書いてからの時間（age）つきで渡す");
  const p2 = await A.adminOnPush(storage, { done: [] }, t0 + A.NOTICE_TTL_MS + 1000);
  const list = await storage.get("admin:notices");
  check(p2.notices.length === 0 && list[0].status === "expired", "15 分たっても受け取られない物は「流していない」にして、もう渡さない");
  check(Object.keys(await A.adminOnPush(storage, undefined, t0)).length === 0, "古いサーバー（お知らせを知らない）には何も足さない");
  const sv = await A.adminRoom(storage, "ads", { token: s.session, body: { enabled: true, intervalMinutes: 5, messages: ["&9宣伝"] } }, t0 + 10);
  const sv2 = await A.adminRoom(storage, "ads", { token: s.session, body: { enabled: true, intervalMinutes: 5, messages: ["&9宣伝2"] } }, t0 + 10);
  check(sv.data.ads.messages[0] === "§9宣伝" && sv2.data.ads.ver > sv.data.ads.ver, "宣伝の &9 は §9 に。同じ時刻に 2 回保存しても版は上がる");
  const exp = await A.adminRoom(storage, "data", { token: s.session, body: {} }, t0 + A.SESSION_MS + 1);
  check(exp.status === 401, "入室の印は 7 日で切れる");
  check(A.gameText("a\u0007b\r\n\n\n\nc&l&Zd§") === "ab\n\nc§l&Zd", "文の掃除（制御文字・改行 3 つ以上・&小文字だけ色・最後の §）");
}

// ---- workerd ----
const toml = fs.readFileSync(path.join(ROOT, "wrangler.toml"), "utf8");
const compatDate = (/^compatibility_date\s*=\s*"([^"]+)"/m.exec(toml) || [])[1];
const flags = [...((/^compatibility_flags\s*=\s*\[([^\]]*)\]/m.exec(toml) || [])[1] || "").matchAll(/"([^"]+)"/g)].map(x => x[1]);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mc-admin-"));
fs.mkdirSync(path.join(tmp, "src"));
const mods = fs.readdirSync(path.join(ROOT, "src")).filter(f => f.endsWith(".js"));
for (const f of mods) fs.copyFileSync(path.join(ROOT, "src", f), path.join(tmp, "src", f));
fs.writeFileSync(path.join(tmp, "assets.js"), `export default { fetch(req) {
  const p = new URL(req.url).pathname;
  if (p === "/_server/admin/") return new Response("<!doctype html><html><body>${MARK}</body></html>", { headers: { "Content-Type": "text/html; charset=utf-8" } });
  return new Response("other:" + p, { status: p === "/admin" ? 404 : 200 });
} };\n`);
fs.writeFileSync(path.join(tmp, "config.capnp"), `using Workerd = import "/workerd/workerd.capnp";
const config :Workerd.Config = (
  services = [ (name = "main", worker = .w), (name = "assets", worker = .a), (name = "net", network = (allow = ["public", "private", "local"])) ],
  sockets = [ (name = "http", address = "127.0.0.1:${PORT}", http = (), service = "main") ],
);
const w :Workerd.Worker = (
  modules = [ (name = "index.js", esModule = embed "src/index.js"),
${mods.filter(f => f !== "index.js").map(f => `    (name = "${f}", esModule = embed "src/${f}")`).join(",\n")} ],
  compatibilityDate = "${compatDate}",
  compatibilityFlags = [${flags.map(f => `"${f}"`).join(", ")}],
  durableObjectNamespaces = [ (className = "GuildRoom", uniqueKey = "guildroom-admin-test", enableSql = true) ],
  durableObjectStorage = (inMemory = void),
  globalOutbound = "net",
  bindings = [ (name = "GUILD", durableObjectNamespace = (className = "GuildRoom")), (name = "ASSETS", service = "assets"),
               (name = "DISCORD_API", text = "http://127.0.0.1:9/api/v10"), (name = "SETUP_KEY", text = "Test-Setup-Key-0123456789abcdef"),
               (name = "SITE_URL", text = "https://tool.example.com"), (name = "HOME_HOST", text = "home.example.com"),
               (name = "KAMEN_HOST", text = "kamen.example.com"), (name = "SERVER_HOST", text = "server.example.com"),
               (name = "SERVER_KEY", text = " ${SERVER_KEY} ") ],
);
const a :Workerd.Worker = ( modules = [ (name = "assets.js", esModule = embed "assets.js") ], compatibilityDate = "${compatDate}" );
`);
const wd = spawn(WORKERD, ["serve", "--experimental", path.join(tmp, "config.capnp")], { stdio: ["ignore", "pipe", "pipe"] });
let wdLog = "";
wd.stdout.on("data", d => (wdLog += d)); wd.stderr.on("data", d => (wdLog += d));
const up = async () => {
  for (let i = 0; i < 100; i++) {
    const ok = await new Promise(r => { const s = net.connect(PORT, "127.0.0.1", () => { s.end(); r(true); }); s.on("error", () => r(false)); });
    if (ok) return true;
    await sleep(100);
  }
  return false;
};
const B = `http://127.0.0.1:${PORT}`;
const getHost = (p, host) => new Promise((resolve, reject) => {
  const r = http.request({ host: "127.0.0.1", port: PORT, path: p, headers: { Host: host } }, res => {
    let body = "";
    res.on("data", d => (body += d));
    res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body }));
  });
  r.on("error", reject);
  r.end();
});
/** ブラウザの代わり（Cookie をおぼえる） */
class Browser {
  constructor(ip) { this.ip = ip; this.cookie = ""; this.setCookie = ""; }
  async call(op, body, extra = {}) {
    const headers = { "CF-Connecting-IP": this.ip, ...(this.cookie ? { Cookie: this.cookie } : {}), ...extra };
    const opt = body === undefined ? { headers } : { method: "POST", headers: { "Content-Type": "application/json", Origin: B, ...headers }, body: JSON.stringify(body) };
    const r = await fetch(B + "/api/mc/admin/" + op, opt);
    const sc = r.headers.get("set-cookie");
    if (sc) {
      this.setCookie = sc;
      const m = /^([^=]+)=([^;]*)/.exec(sc);
      this.cookie = m && m[2] ? `${m[1]}=${m[2]}` : "";
    }
    let j = {};
    try { j = await r.json(); } catch (e) { j = {}; }
    return { status: r.status, ...j };
  }
}
const push = async body => (await fetch(B + "/api/mc/push", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${SERVER_KEY}` }, body: JSON.stringify(body) })).json();

try {
  if (!(await up())) throw new Error("workerd が起動しませんでした\n" + wdLog);

  console.log("ページ（server.〜/admin）");
  {
    const r = await getHost("/admin", "server.example.com");
    check(r.status === 200 && r.body.includes(MARK), "server.〜/admin で public/_server/admin/ を返す");
    check(r.headers["cache-control"] === "no-store" && r.headers["x-frame-options"] === "DENY" && /noindex/.test(r.headers["x-robots-tag"]) && /frame-ancestors 'none'/.test(r.headers["content-security-policy"]), "検索に出さない・キャッシュしない・ほかのページに埋めこませない");
    const r2 = await getHost("/admin/", "server.example.com");
    check(r2.status === 200 && r2.body.includes(MARK), "/admin/ でも同じ");
    const t = await getHost("/admin", "tool.example.com");
    check(!t.body.includes(MARK), "ほかのアドレスの /admin では出さない");
  }

  const owner = new Browser("10.0.0.1");
  console.log("最初の設定（オーナー）");
  {
    const s0 = await owner.call("state");
    check(s0.ok && s0.hasUsers === false && s0.me === null, "まだ管理者はいない");
    const bad = await owner.call("setup", { key: "wrong", name: "MaYo", password: "password123" });
    check(bad.status === 401 && !owner.cookie, "合言葉が違うと 401（印は渡さない）");
    const nop = await owner.call("setup", { key: SERVER_KEY, name: "MaYo", password: "short" });
    check(nop.status === 400, "短いパスワードは 400");
    const badName = await owner.call("setup", { key: SERVER_KEY, name: "<b>x", password: "password123" });
    check(badName.status === 400, "変な名前は 400");
    const ok = await owner.call("setup", { key: ` ${SERVER_KEY}\n`, name: "MaYo", password: "password123" });
    check(ok.status === 200 && ok.ok && ok.created && ok.me.owner === true, "合言葉（前後の空白は無視）でオーナーができる");
    check(/^mayo_admin=[0-9a-f]{64}; Max-Age=604800; Path=\/; HttpOnly; SameSite=Strict$/.test(owner.setCookie), "入室の印は HttpOnly・SameSite=Strict・7 日（http なので Secure なし）");
    const s1 = await owner.call("state");
    check(s1.hasUsers && s1.me && s1.me.name === "MaYo", "入ったまま");
    const ev = new Browser("10.0.0.9");
    check((await ev.call("state")).me === null, "ほかの人は入っていない");
    check((await ev.call("data")).status === 401, "入っていない人には data を見せない");
    check((await ev.call("send", { text: "x" })).status === 401, "入っていない人は送れない");
  }

  console.log("ほかのサイトからの送信よけ");
  {
    const cross = await owner.call("send", { text: "hack" }, { Origin: "https://evil.example.com" });
    check(cross.status === 403, "Origin がちがうと 403");
    const r = await fetch(B + "/api/mc/admin/send", { method: "POST", headers: { Cookie: owner.cookie, "Content-Type": "text/plain" }, body: JSON.stringify({ text: "x" }) });
    check(r.status === 415, "JSON でない送り方は 415");
    const g = await fetch(B + "/api/mc/admin/send", { headers: { Cookie: owner.cookie } });
    check(g.status === 405, "GET では送れない");
  }

  let nid = "";
  console.log("ログを送る → サーバーが受け取る → 届きました");
  {
    const d = await owner.call("data");
    check(d.ok && d.users.length === 1 && d.kinds.length >= 6 && d.roles.length === 4, "data に管理者・ログの種類・サーバーの種類");
    const empty = await owner.call("send", { kind: "info", text: "  §e  " });
    check(empty.status === 400, "中身が色の記号だけなら 400");
    const none = await owner.call("send", { kind: "info", text: "x", to: { game: false, discord: false } });
    check(none.status === 400, "送る先が無いと 400");
    const s = await owner.call("send", { kind: "event", text: "今日の &e20時&f からイベント！", from: "運営", to: { game: true, title: true, sound: true, discord: true }, servers: ["hub", "mini", "nope"] });
    nid = s.notice?.id;
    check(s.ok && s.notice.status === "wait" && s.notice.text === "今日の §e20時§f からイベント！" && s.notice.label === "イベント" && s.notice.color === "§d", "送れる（&e は §e に。種類の色と名前が付く）");
    check(JSON.stringify(s.notice.servers) === '["hub","mini"]' && s.notice.from === "運営" && s.notice.by === "MaYo", "知らないサーバーの名前は外す・誰からの連絡か・送った人");
    const old = await push({ status: { online: 3 } });
    check(old.ok && !("notices" in old) && !("ads" in old), "お知らせを知らない古いサーバーへの返事は、いままでどおり");
    const p = await push({ status: { online: 3 }, notices: { done: [], adsVer: 0, ads: { ver: 0, enabled: true, intervalMinutes: 5, mode: "rotate", servers: [], messages: ["§9宣伝"], lastAt: 0, nextAt: Date.now() + 60000, sent: 0 } } });
    const got = (p.notices || []).find(n => n.id === nid);
    check(got && got.to.title === true && got.age >= 0 && got.age < 10000 && !("ads" in p), "新しいサーバーにはお知らせを渡す（まだ宣伝を保存していないので宣伝は渡さない）");
    const p2 = await push({ status: { online: 3 }, notices: { done: [{ id: nid, servers: 2, players: 7 }], adsVer: 0 } });
    check(!(p2.notices || []).some(n => n.id === nid), "「流した」と言われた物は、もう渡さない");
    const d2 = await owner.call("data");
    const h = d2.notices.find(n => n.id === nid);
    check(h && h.status === "done" && h.result.servers === 2 && h.result.players === 7, "ページに「届きました（2 台・7 人）」");
    check(d2.vps && d2.vps.ads.messages[0] === "§9宣伝" && d2.status.online === 3, "サーバーのいまの宣伝と人数がページで見える");
    for (let i = 0; i < 5; i++) await owner.call("send", { kind: "info", text: "連打 " + i });
    const over = await owner.call("send", { kind: "info", text: "7 回目" });
    check(over.status === 429, "1 分に 6 回より多くは送れない");
  }

  console.log("宣伝");
  {
    const bad = await owner.call("ads", { enabled: true, intervalMinutes: 0, messages: ["a"] });
    check(bad.status === 400, "間隔 0 分は 400");
    const none = await owner.call("ads", { enabled: true, intervalMinutes: 5, messages: [" "] });
    check(none.status === 400, "流すのに文が無いと 400");
    const s = await owner.call("ads", { enabled: true, intervalMinutes: 7, mode: "random", servers: ["hub"], messages: ["&9&lDiscord&r discord.gg/mdzTpuqpYd", "2 つ目"] });
    check(s.ok && s.ads.ver > 0 && s.ads.intervalMinutes === 7 && s.ads.messages[0] === "§9§lDiscord§r discord.gg/mdzTpuqpYd" && s.ads.by === "MaYo", "保存できる");
    const p = await push({ status: {}, notices: { done: [], adsVer: 0 } });
    check(p.ads && p.ads.ver === s.ads.ver && p.ads.mode === "random" && JSON.stringify(p.ads.servers) === '["hub"]', "サーバーの版がちがうと宣伝の設定を渡す");
    const p2 = await push({ status: {}, notices: { done: [], adsVer: s.ads.ver } });
    check(!("ads" in p2), "同じ版なら渡さない");
    // 連打の制限（1 分 6 回）が残っているので、今すぐ流すは別の管理者で確かめる（下）
  }

  const kaito = new Browser("10.0.0.2");
  console.log("管理者を足す・ログイン・自分のパスワード");
  {
    const add = await owner.call("users", { op: "add", name: "Kaito", password: "firstpass1" });
    check(add.ok && add.users.length === 2, "オーナーは管理者を足せる");
    check((await owner.call("users", { op: "add", name: "kaito", password: "firstpass1" })).status === 409, "同じ名前（大文字小文字ちがい）は足せない");
    const no = await kaito.call("login", { name: "Kaito", password: "wrongpass" });
    check(no.status === 401 && no.error === "名前かパスワードが違います", "パスワードが違うと 401");
    const nouser = await kaito.call("login", { name: "nobody", password: "whatever1" });
    check(nouser.status === 401 && nouser.error === "名前かパスワードが違います", "いない名前も同じ言い方（いるかどうかを知られない）");
    const ok = await kaito.call("login", { name: " kaito ", password: "firstpass1" });
    check(ok.ok && ok.me.name === "Kaito" && ok.me.owner === false, "ログインできる（名前の大文字小文字・空白は気にしない）");
    check((await kaito.call("users", { op: "add", name: "X", password: "password1" })).status === 403, "オーナーでない人は管理者を足せない");
    const ad = await kaito.call("adnow", { index: 1 });
    check(ad.ok && ad.notice.ad === true && ad.notice.text === "2 つ目" && JSON.stringify(ad.notice.servers) === '["hub"]', "宣伝を今すぐ 1 回（宣伝のサーバーの設定で）");
    const p = await push({ status: {}, notices: { done: [], adsVer: 1 } });
    check((p.notices || []).some(n => n.id === ad.notice.id && n.ad === true), "今すぐの宣伝もサーバーに渡る");
    const kaito2 = new Browser("10.0.0.3");
    await kaito2.call("login", { name: "Kaito", password: "firstpass1" });
    const wrongOld = await kaito.call("password", { old: "nope", password: "newpass123" });
    check(wrongOld.status === 401, "いまのパスワードが違うと変えられない");
    const ch = await kaito.call("password", { old: "firstpass1", password: "newpass123" });
    check(ch.ok, "自分のパスワードを変えられる");
    check((await kaito.call("data")).ok === true, "変えた端末は入ったまま");
    check((await kaito2.call("data")).status === 401, "ほかの端末の印は消える");
    check((await new Browser("10.0.0.4").call("login", { name: "Kaito", password: "firstpass1" })).status === 401, "古いパスワードではもう入れない");
  }

  console.log("オーナーの操作（決め直す・オーナーにする・消す）");
  {
    check((await owner.call("users", { op: "remove", name: "MaYo" })).status === 400, "自分は消せない");
    const rs = await owner.call("users", { op: "reset", name: "Kaito", password: "resetpass9" });
    check(rs.ok, "パスワードを決め直せる");
    check((await kaito.call("data")).status === 401, "決め直すと、その人の印は消える");
    const back = await kaito.call("login", { name: "Kaito", password: "resetpass9" });
    check(back.ok, "新しいパスワードで入れる");
    const ow = await owner.call("users", { op: "owner", name: "Kaito", owner: true });
    check(ow.ok && ow.users.find(u => u.name === "Kaito").owner === true, "オーナーにできる");
    const add = await kaito.call("users", { op: "add", name: "Sora", password: "sorapass1" });
    check(add.ok, "オーナーになった人は管理者を足せる");
    const rm = await owner.call("users", { op: "remove", name: "Kaito" });
    check(rm.ok && !rm.users.some(u => u.name === "Kaito"), "消せる");
    check((await kaito.call("data")).status === 401, "消された人の印はもう使えない");
    for (let i = 3; i <= 10; i++) await owner.call("users", { op: "add", name: "Admin" + i, password: "password1" });
    const full = await owner.call("users", { op: "add", name: "Admin11", password: "password1" });
    check(full.status === 400 && (await owner.call("data")).users.length === 10, "管理者は 10 人まで");
  }

  console.log("総当たりよけ");
  {
    const atk = new Browser("10.0.0.50");
    for (let i = 0; i < 5; i++) await atk.call("login", { name: "Sora", password: "bad" + i });
    const locked = await new Browser("10.0.0.51").call("login", { name: "Sora", password: "sorapass1" });
    check(locked.status === 429 && /分ほど入れません/.test(locked.error), "同じ名前で 5 回まちがえると、正しいパスワードでも 15 分入れない");
    const atk2 = new Browser("10.0.0.60");
    for (let i = 0; i < 10; i++) await atk2.call("login", { name: "Admin" + (3 + (i % 5)), password: "bad" + i });
    const ipb = await atk2.call("login", { name: "Admin9", password: "password1" });
    check(ipb.status === 429, "同じ IP から 10 回まちがえると、その IP からは入れない");
    const other = await new Browser("10.0.0.61").call("login", { name: "Admin9", password: "password1" });
    check(other.ok, "ほかの IP からは入れる");
    const atk3 = new Browser("10.0.0.70");
    for (let i = 0; i < 10; i++) await atk3.call("setup", { key: "guess" + i, name: "MaYo", password: "hijacked1" });
    const st = await atk3.call("setup", { key: SERVER_KEY, name: "MaYo", password: "hijacked1" });
    check(st.status === 429, "合言葉の総当たりも 10 回で止まる");
  }

  console.log("オーナーがパスワードを忘れた時・ログアウト");
  {
    const forgot = new Browser("10.0.0.80");
    const r = await forgot.call("setup", { key: SERVER_KEY, name: "mayo", password: "brandnew99" });
    check(r.ok && r.created === false && r.me.name === "MaYo" && r.me.owner, "合言葉で、今のオーナーのパスワードを決め直せる（名前はそのまま）");
    check((await owner.call("data")).status === 401, "決め直す前の印は使えない");
    const lo = await forgot.call("logout", {});
    check(lo.ok && /Max-Age=0/.test(forgot.setCookie), "ログアウトで印を消す");
    check((await forgot.call("state")).me === null, "ログアウトしたら入っていない");
  }
} catch (e) {
  console.log("  NG  " + (e.stack || e));
  fail++;
} finally {
  wd.kill();
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* 消せなくてもよい */ }
}
if (fail) { console.log(`\n${fail} 件 NG`); process.exit(1); }
console.log("\nぜんぶ ok");
