// =====================================================================
//  仮面部鯖のページ（server.m-ayosaba.com）のテスト：いまの人数・サーバーとのやりとり・ランクの購入
//
//  使い方（このフォルダで）:  npm install && node test/mcserver.test.mjs
//  workerd（Cloudflare Workers と同じ実行環境）を直接動かします。Stripe は、このテストの中の「にせの Stripe」を使うので、
//  本当の Stripe には何も送りません（お金は動きません）。
//  制作: MaYo (mayo01297)  二次配布禁止
// =====================================================================
import fs from "node:fs";
import os from "node:os";
import net from "node:net";
import http from "node:http";
import path from "node:path";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const WORKERD = require("workerd").default;
const PORT = 8741, STRIPE_PORT = 8742;
const SERVER_KEY = "test-server-key-0123456789";
const STRIPE_KEY = "sk_test_fake_0123456789";
const MARK = "SERVER-PAGE-BODY-MARKER";
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fail = 0;
const check = (c, m) => { console.log((c ? "  ok  " : "  NG  ") + m); if (!c) fail++; };

// ---- にせの Stripe ----
const sessions = new Map();
const stripeCalls = [];
let seq = 0;
const stripeSrv = http.createServer((req, res) => {
  let body = "";
  req.on("data", d => (body += d));
  req.on("end", () => {
    const u = new URL(req.url, "http://x");
    stripeCalls.push({ method: req.method, path: u.pathname, auth: req.headers.authorization || "" });
    const send = (code, j) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(j)); };
    if (req.headers.authorization !== `Bearer ${STRIPE_KEY}`) return send(401, { error: { message: "bad key" } });
    if (req.method === "POST" && u.pathname === "/v1/checkout/sessions") {
      const f = new URLSearchParams(body);
      const id = `cs_test_a${String(++seq).padStart(12, "0")}`;
      const s = {
        object: "checkout.session", id, url: `https://checkout.stripe.com/c/pay/${id}`, status: "open", payment_status: "unpaid",
        amount_total: Number(f.get("line_items[0][price_data][unit_amount]")), currency: f.get("line_items[0][price_data][currency]"),
        metadata: { mc_site: f.get("metadata[mc_site]"), mc_name: f.get("metadata[mc_name]"), mc_rank: f.get("metadata[mc_rank]") },
        success_url: f.get("success_url"), cancel_url: f.get("cancel_url"), mode: f.get("mode"), created: Math.floor(Date.now() / 1000),
      };
      sessions.set(id, s);
      return send(200, s);
    }
    if (req.method === "GET" && u.pathname === "/v1/checkout/sessions") return send(200, { object: "list", data: [...sessions.values()].reverse() });
    const m = /^\/v1\/checkout\/sessions\/(cs_[A-Za-z0-9_]+)$/.exec(u.pathname);
    if (req.method === "GET" && m) return sessions.has(m[1]) ? send(200, sessions.get(m[1])) : send(404, { error: { message: "No such checkout.session" } });
    send(404, { error: { message: "not found" } });
  });
});
await new Promise(r => stripeSrv.listen(STRIPE_PORT, "127.0.0.1", r));
const pay = id => { const s = sessions.get(id); s.status = "complete"; s.payment_status = "paid"; };

// ---- workerd ----
const toml = fs.readFileSync(path.join(ROOT, "wrangler.toml"), "utf8");
const compatDate = (/^compatibility_date\s*=\s*"([^"]+)"/m.exec(toml) || [])[1];
const flags = [...((/^compatibility_flags\s*=\s*\[([^\]]*)\]/m.exec(toml) || [])[1] || "").matchAll(/"([^"]+)"/g)].map(x => x[1]);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mc-server-"));
fs.mkdirSync(path.join(tmp, "src"));
const mods = fs.readdirSync(path.join(ROOT, "src")).filter(f => f.endsWith(".js"));
for (const f of mods) fs.copyFileSync(path.join(ROOT, "src", f), path.join(tmp, "src", f));
fs.writeFileSync(path.join(tmp, "assets.js"), `export default { fetch(req) {
  const p = new URL(req.url).pathname;
  if (p === "/_server/") return new Response("<!doctype html><html><body>${MARK}</body></html>", { headers: { "Content-Type": "text/html; charset=utf-8" } });
  return new Response("other:" + p, { status: 200 });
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
  durableObjectNamespaces = [ (className = "GuildRoom", uniqueKey = "guildroom-mc-test", enableSql = true) ],
  durableObjectStorage = (inMemory = void),
  globalOutbound = "net",
  bindings = [ (name = "GUILD", durableObjectNamespace = (className = "GuildRoom")), (name = "ASSETS", service = "assets"),
               (name = "DISCORD_API", text = "http://127.0.0.1:9/api/v10"), (name = "SETUP_KEY", text = "Test-Setup-Key-0123456789abcdef"),
               (name = "SITE_URL", text = "https://tool.example.com"), (name = "HOME_HOST", text = "home.example.com"),
               (name = "KAMEN_HOST", text = "kamen.example.com"), (name = "SERVER_HOST", text = "server.example.com"),
               (name = "SERVER_KEY", text = "  ${SERVER_KEY} "), (name = "STRIPE_SECRET_KEY", text = " ${STRIPE_KEY}  "),
               (name = "STRIPE_API", text = "http://127.0.0.1:${STRIPE_PORT}"), (name = "STRIPE_SYNC_MS", text = "0") ],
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
const get = (p, h = {}) => fetch(B + p, { headers: h, redirect: "manual" });
const getJ = async p => (await get(p)).json();
// fetch は Host を変えられないので、ページの振り分けは http.request で
const getHost = (p, host) => new Promise((resolve, reject) => {
  const r = http.request({ host: "127.0.0.1", port: PORT, path: p, headers: { Host: host } }, res => {
    let body = "";
    res.on("data", d => (body += d));
    res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body }));
  });
  r.on("error", reject);
  r.end();
});
const post = (p, body, h = {}) => fetch(B + p, { method: "POST", headers: { "Content-Type": "application/json", ...h }, body: JSON.stringify(body) });
const push = (body, key = SERVER_KEY) => post("/api/mc/push", body, key ? { Authorization: `Bearer ${key}` } : {});

try {
  if (!(await up())) throw new Error("workerd が起動しませんでした\n" + wdLog);

  console.log("ページ（server.〜 の /）");
  {
    const r = await getHost("/", "server.example.com");
    check(r.status === 200 && r.body.includes(MARK), "server.〜 の / で public/_server/ を返す");
    const k = await getHost("/", "kamen.example.com");
    check(k.status === 200 && k.body === "other:/_kamen/", "kamen.〜 の / はいままでどおり public/_kamen/");
    const w = await getHost("/?a=1", "www.server.example.com");
    check(w.status === 301 && w.headers.location === "https://server.example.com/?a=1", "www.server.〜 は www なしへ");
  }

  console.log("いまの人数・サーバーからの送信");
  {
    const s0 = await getJ("/api/mc/status");
    check(s0.ok === true && s0.live === false, "まだ何も届いていない時は live: false");
    check((await push({ status: { online: 3 } }, "")).status === 401, "合言葉なしは 401");
    check((await push({ status: { online: 3 } }, "wrong-key")).status === 401, "合言葉が違うと 401");
    // シークレットの前後に空白が入っていても（コピーした時に入りやすい）通る
    check((await push({ status: {} }, SERVER_KEY)).status === 200, "サイトのシークレットの前後に空白があっても、合言葉が合えば通る");
    const r = await push({
      status: { online: 7, max: 60, hub: 3, pvp: 1, mini: 0, piero: 3, queue: 2, matches: 1, pvpOpen: true, at: 1 },
      players: [["MaYo1234", "default"], ["Plus Guy", "plus"], ["BigU", "ultimate"], ["仮面 太郎", "default"]],
      done: [],
    });
    const j = await r.json();
    check(r.status === 200 && j.ok && Array.isArray(j.orders) && j.orders.length === 0, "合言葉が合えば受け取って、注文は 0 件");
    const s1 = await getJ("/api/mc/status");
    check(s1.live === true && s1.online === 7 && s1.hub === 3 && s1.piero === 3 && s1.queue === 2, "いまの人数が読める");
    check(Math.abs(s1.at - Date.now()) < 10000, "時刻はサーバーの時計ではなく、受け取った時刻");
    const r2 = await push({ status: { online: -5, hub: "abc", mini: 1e9 } });
    const s2 = await getJ("/api/mc/status");
    check(r2.status === 200 && s2.online === 0 && s2.hub === 0 && s2.mini === 100000, "変な数は 0〜100000 にそろえる");
    await push({ status: { online: 7, max: 60, hub: 3, pvp: 1, mini: 0, piero: 3, queue: 2, matches: 1 } });
  }

  console.log("ランクの購入：確認");
  {
    const info = await getJ("/api/store/info");
    check(info.enabled === true && info.test === true && info.linked === true, "買える・テストのキー・サーバーとつながっている");
    check(info.ranks.map(r => `${r.id}:${r.price}`).join(",") === "plus:100,ultimate:500", "値段は ＋ 100 円・U 500 円");
    const a = await getJ("/api/store/check?name=" + encodeURIComponent("nobody here"));
    check(a.ok && a.found === false, "来たことのない人は found: false");
    const b = await getJ("/api/store/check?name=" + encodeURIComponent("  mayo1234 "));
    check(b.found && b.name === "MaYo1234" && b.rank === "default" && b.prices.plus === 100 && b.prices.ultimate === 500, "大文字小文字・前後の空白はちがっても見つかる。一般は ＋ 100・U 500");
    const c = await getJ("/api/store/check?name=" + encodeURIComponent("plus  guy"));
    check(c.found && c.prices.plus === null && c.prices.ultimate === 400, "＋ランクの人は ＋ は買えず、U は差額の 400 円");
    const d = await getJ("/api/store/check?name=BigU");
    check(d.found && d.prices.plus === null && d.prices.ultimate === null, "U ランクの人はどちらも買えない");
    const e = await getJ("/api/store/check?name=" + encodeURIComponent("仮面 太郎"));
    check(e.found && e.name === "仮面 太郎", "日本語のゲーマータグも見つかる");
    const f = await getJ("/api/store/check?name=" + encodeURIComponent("<script>"));
    check(f.ok === false, "変な文字は受け付けない");
  }

  console.log("ランクの購入：支払いページ");
  let paidId = "";
  {
    const noAgree = await post("/api/store/checkout", { name: "MaYo1234", rank: "plus" });
    check(noAgree.status === 400, "利用規約に同意していないと 400");
    const unknown = await post("/api/store/checkout", { name: "nobody", rank: "plus", agree: true });
    check(unknown.status === 404, "来たことのない人は 404");
    const op = await post("/api/store/checkout", { name: "MaYo1234", rank: "op", agree: true });
    check(op.status === 400, "OP・YT などは買えない");
    const have = await post("/api/store/checkout", { name: "BigU", rank: "plus", agree: true });
    check(have.status === 409, "もう持っている（それより上の）ランクは 409");
    const before = stripeCalls.length;
    const r = await post("/api/store/checkout", { name: "mayo1234", rank: "plus", agree: true });
    const j = await r.json();
    check(r.status === 200 && j.ok && /^https:\/\/checkout\.stripe\.com\//.test(j.url), "支払いページの URL が返る");
    const s = [...sessions.values()].at(-1);
    paidId = s.id;
    check(stripeCalls.length === before + 1 && s.mode === "payment" && s.currency === "jpy" && s.amount_total === 100, "Stripe に 100 円（jpy）の支払いを頼んだ");
    check(s.metadata.mc_name === "MaYo1234" && s.metadata.mc_rank === "plus" && s.metadata.mc_site === "server", "注文にゲーマータグ（サーバーでの書き方）とランクが入る");
    check(s.success_url === "https://server.example.com/?paid={CHECKOUT_SESSION_ID}#store" && s.cancel_url.startsWith("https://server.example.com/"), "支払いのあとは server.〜 に戻る");
    const up4 = await post("/api/store/checkout", { name: "Plus Guy", rank: "ultimate", agree: true });
    check(up4.status === 200 && [...sessions.values()].at(-1).amount_total === 400, "＋ → U は 400 円");
  }

  console.log("支払いのあと");
  {
    const bad = await get("/api/store/session?id=abc");
    check(bad.status === 400, "注文番号の形が違うと 400");
    const s0 = await getJ("/api/store/session?id=" + paidId);
    check(s0.ok && s0.paid === false, "まだ払っていない時は paid: false");
    pay(paidId);
    const s1 = await getJ("/api/store/session?id=" + paidId);
    check(s1.ok && s1.paid && s1.name === "MaYo1234" && s1.rank === "plus" && s1.granted === false, "払ったら paid: true（サーバーで付けるのはこれから）");
    const again = await post("/api/store/checkout", { name: "MaYo1234", rank: "plus", agree: true });
    check(again.status === 409, "支払いが終わって付ける前の同じランクは、もう一度買えない");
    const p1 = await (await push({ status: { online: 7 } })).json();
    const o = p1.orders.find(x => x.id === paidId);
    check(!!o && o.name === "MaYo1234" && o.rank === "plus" && o.amount === 100, "サーバーへの返事に、付けてほしい注文が入る");
    const p2 = await (await push({ status: { online: 7 } })).json();
    check(p2.orders.filter(x => x.id === paidId).length === 1, "付けたと言われるまでは、毎回入る（1 回だけ）");
    const p3 = await (await push({ status: { online: 7 }, done: [paidId], players: [["MaYo1234", "plus"], ["Plus Guy", "plus"], ["BigU", "ultimate"]] })).json();
    check(!p3.orders.some(x => x.id === paidId), "付けたと言われたら、もう入らない");
    const s2 = await getJ("/api/store/session?id=" + paidId);
    check(s2.granted === true, "お礼のページにも「付きました」と出る");
    const c = await getJ("/api/store/check?name=MaYo1234");
    check(c.rank === "plus" && c.prices.plus === null && c.prices.ultimate === 400, "サーバーから届いた新しいランクで、次は差額で U が買える");
  }

  console.log("支払いのページを閉じた人の分（Stripe に聞きに行く）");
  {
    const s = [...sessions.values()].find(x => x.metadata.mc_name === "Plus Guy");
    pay(s.id);
    const before = stripeCalls.filter(x => x.method === "GET" && x.path === "/v1/checkout/sessions").length;
    const p = await (await push({ status: { online: 7 } })).json();
    const after = stripeCalls.filter(x => x.method === "GET" && x.path === "/v1/checkout/sessions").length;
    check(after === before + 1, "サーバーが送ってきた時に Stripe の支払いの一覧を読む");
    const o = p.orders.find(x => x.id === s.id);
    check(!!o && o.name === "Plus Guy" && o.rank === "ultimate" && o.amount === 400, "お礼のページを見なかった人の注文も、サーバーに渡る");
    // ほかのサイトの支払い・払っていない支払いは入らない
    sessions.set("cs_test_other000000001", { object: "checkout.session", id: "cs_test_other000000001", status: "complete", payment_status: "paid", amount_total: 999, metadata: { mc_name: "X", mc_rank: "plus" } });
    sessions.set("cs_test_unpaid00000001", { object: "checkout.session", id: "cs_test_unpaid00000001", status: "open", payment_status: "unpaid", amount_total: 100, metadata: { mc_site: "server", mc_name: "Y", mc_rank: "plus" } });
    const p2 = await (await push({ status: { online: 7 } })).json();
    check(!p2.orders.some(x => x.id.startsWith("cs_test_other") || x.id.startsWith("cs_test_unpaid")), "このサイトの物ではない支払い・払っていない支払いは入らない");
    check(stripeCalls.every(x => x.auth === `Bearer ${STRIPE_KEY}`), "Stripe にはシークレットキーで聞いている");
  }

  console.log("知らない注文");
  {
    const r = await get("/api/store/session?id=cs_test_zzzzzzzzzzzz");
    check(r.status === 404, "知らない注文は 404");
  }
} catch (e) {
  console.log("  NG  " + (e.stack || e));
  fail++;
} finally {
  wd.kill();
  stripeSrv.close();
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* 無視 */ }
}
if (fail) { console.log(`\n${fail} 件 NG\n` + wdLog.slice(-3000)); process.exit(1); }
console.log("\nぜんぶ ok");
