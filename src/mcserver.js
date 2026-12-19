// =====================================================================
//  仮面部鯖（Minecraft サーバー）のページ server.m-ayosaba.com の API
//   - GET  /api/mc/status      … いまの人数（サーバーが 10 秒ごとに送ってくる）
//   - POST /api/mc/push        … サーバー（VPS の管理プログラム）から：人数・来たことのある人の名前とランク・付け終わった注文
//                                 返事で「まだ付けていない注文」と、管理者用ページのお知らせ・宣伝の設定を返す（サーバーに外からつなぐ口は要らない）
//                                 合言葉はシークレット SERVER_KEY（サーバーの data/site.json の key と同じ）
//   - GET  /api/store/info     … ランクを買えるか（STRIPE_SECRET_KEY が入っているか）と値段
//   - GET  /api/store/check    … ?name=<ゲーマータグ> そのプレイヤーがいるか・いまのランク
//   - POST /api/store/checkout … { name, rank, agree } Stripe の支払いページを作って、その URL を返す
//   - GET  /api/store/session  … ?id=<cs_…> 支払いが終わったか（支払いのあとのお礼の表示）
//   - /api/mc/admin/〜         … 管理者用ページ（server.m-ayosaba.com/admin）。src/mcadmin.js
//  支払いは Stripe Checkout（カード・コンビニなどは Stripe のダッシュボードで選ぶ）。カードの番号はこのサイトを通らない
//  データは Durable Object（GUILD）の "__mcserver__" という部屋に入れる（中身は GuildRoom.fetch の /mc/〜 → mcRoom）
//  制作: MaYo (mayo01297)  二次配布禁止
// =====================================================================

/** 売るランク（値段は円。U は Discord のブーストでももらえるが、それは Discord のチケットで手で付ける） */
export const SHOP_RANKS = {
  plus: { id: "plus", label: "＋", name: "＋ランク", price: 100, level: 1 },
  ultimate: { id: "ultimate", label: "U", name: "U ランク", price: 500, level: 2 },
};
/** サーバーのランクの強さ（config/network.json の level と同じ） */
export const RANK_LEVEL = { default: 0, plus: 1, ultimate: 2, yt: 3, op: 4 };
export const RANK_LABEL = { default: "なし", plus: "＋", ultimate: "U", yt: "YT", op: "OP" };

/** ＋ランクの人が U ランクにする時は、差額（500 − 100 = 400 円）。false にすると、いつも 500 円 */
const UPGRADE_PAYS_DIFFERENCE = true;

import { handleAdminApi, adminRoom, adminOnPush } from "./mcadmin.js";

const STATUS_FRESH_MS = 2 * 60000;          // これより古い人数は「いま」ではない
const PENDING_LIMIT_MS = 30 * 60000;        // 支払いページは 30 分で切れる（Stripe の最短）
// Xbox のゲーマータグ（Switch・スマホの人も Xbox のゲーマータグ）。新しいゲーマータグは日本語や #1234 も使えるので、ゆるく見る
// （本当にいる人かは、サーバーが送ってくる「来たことのある人」の名前で確かめる）
export function okName(n) {
  const t = String(n || "").trim();
  return [...t].length >= 1 && [...t].length <= 24 && !/[\u0000-\u001f\u007f<>"'`\\]/.test(t);
}

const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra } });

export const mcRoomStub = env => env.GUILD.get(env.GUILD.idFromName("__mcserver__"));
const callRoom = async (env, path, body) => {
  const r = await mcRoomStub(env).fetch("https://room/mc/" + path, body === undefined ? undefined : { method: "POST", body: JSON.stringify(body) });
  return r.json();
};

/** ゲーマータグ → 比べるための形（小文字・前後の空白なし・空白 1 つに） */
export function nameKey(n) {
  return String(n || "").trim().replace(/\s+/g, " ").toLowerCase();
}

/** 値段（いまのランクから上げる時） */
export function priceFor(rank, current) {
  const r = SHOP_RANKS[rank];
  if (!r) return 0;
  const cur = SHOP_RANKS[current];
  if (UPGRADE_PAYS_DIFFERENCE && cur && cur.level < r.level) return r.price - cur.price;
  return r.price;
}

// シークレットは、前後の空白・改行・かぎかっこを取ってから使う（コピーして貼った時に入りやすい。合言葉と Stripe のキーに空白は無い）
function cleanSecret(v) {
  return String(v ?? "").replace(/[\s\u3000\u200b-\u200d\ufeff]+/g, "").replace(/^["'「『]+|["'」』]+$/g, "");
}
function withCleanSecrets(env) {
  return Object.assign(Object.create(env || null), { SERVER_KEY: cleanSecret(env?.SERVER_KEY), STRIPE_SECRET_KEY: cleanSecret(env?.STRIPE_SECRET_KEY) });
}

async function sameText(a, b) {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([a, b].map(v => crypto.subtle.digest("SHA-256", enc.encode(String(v)))));
  const p = new Uint8Array(x), q = new Uint8Array(y);
  let d = 0;
  for (let i = 0; i < p.length; i++) d |= p[i] ^ q[i];
  return d === 0 && String(a).length > 0;
}

// ---------------------------------------------------------------------
//  Stripe（API キーはシークレット STRIPE_SECRET_KEY。sk_test_〜 ならテスト、sk_live_〜 なら本番）
// ---------------------------------------------------------------------
function form(obj, prefix = "", out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === "object") form(v, key, out);
    else out.append(key, String(v));
  }
  return out;
}
async function stripe(env, method, path, params) {
  const api = String(env.STRIPE_API || "https://api.stripe.com").replace(/\/$/, "");
  const init = { method, headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, "Stripe-Version": "2024-06-20" } };
  let url = `${api}/v1/${path}`;
  if (params && method === "GET") url += "?" + form(params).toString();
  else if (params) { init.body = form(params).toString(); init.headers["Content-Type"] = "application/x-www-form-urlencoded"; }
  const r = await fetch(url, init);
  let j = {};
  try { j = await r.json(); } catch (e) { j = {}; }
  if (!r.ok) {
    const err = new Error(j?.error?.message || `Stripe HTTP ${r.status}`);
    err.status = r.status;
    throw err;
  }
  return j;
}
/** 支払いが終わった（お金を受け取った）このサイトの注文か。終わっていれば { id, name, rank, amount } */
export function paidOrder(s) {
  if (!s || s.object !== "checkout.session") return null;
  if (s.status !== "complete" || s.payment_status !== "paid") return null;
  const md = s.metadata || {};
  if (md.mc_site !== "server" || !SHOP_RANKS[md.mc_rank] || !md.mc_name) return null;
  return { id: s.id, name: md.mc_name, rank: md.mc_rank, amount: s.amount_total ?? null };
}

/** ページのアドレス（支払いのあと戻る所） */
function pageOrigin(env, url) {
  const h = String(env.SERVER_HOST || "").trim();
  return h ? `https://${h}` : url.origin;
}

// ---------------------------------------------------------------------
//  Worker（src/index.js から呼ぶ）
// ---------------------------------------------------------------------
export async function handleMcApi(request, rawEnv, url, path) {
  const env = withCleanSecrets(rawEnv);
  // 管理者用ページ（お知らせ・宣伝・管理者）
  if (path.startsWith("/api/mc/admin/")) return handleAdminApi(request, env, url, path);
  // いまの人数（だれでも）
  if (path === "/api/mc/status" && request.method === "GET") {
    const s = await callRoom(env, "status");
    const live = !!(s.status && Date.now() - s.status.at < STATUS_FRESH_MS);
    return json({ ok: true, live, ...(s.status || {}), now: Date.now() }, 200, { "Cache-Control": "public, max-age=15", "Access-Control-Allow-Origin": "*" });
  }

  // サーバーから
  if (path === "/api/mc/push" && request.method === "POST") {
    const key = env.SERVER_KEY;
    const auth = cleanSecret((request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, ""));
    if (!key) return json({ ok: false, error: "サイトにシークレット SERVER_KEY が入っていません" }, 401);
    if (!(await sameText(auth, key))) return json({ ok: false, error: "合言葉が違います" }, 401);
    let body = {};
    try { body = await request.json(); } catch (e) { return json({ ok: false, error: "JSON ではありません" }, 400); }
    const r = await callRoom(env, "push", body);
    // 支払いが終わったのにまだ知らない注文を Stripe に聞きに行く（支払いのあとのページを閉じた人の分）
    //   支払いページを作ってから 2 日は 1 分ごと、ほかは 15 分ごと（STRIPE_SYNC_MS で 1 分の方を変えられる。テスト用）
    const now = Date.now();
    const fast = Number.isFinite(Number(env.STRIPE_SYNC_MS)) && env.STRIPE_SYNC_MS !== undefined ? Number(env.STRIPE_SYNC_MS) : 60e3;
    const every = now - (r.lastCheckoutAt || 0) < 2 * 86400e3 ? fast : Math.max(fast, 15 * 60e3);
    if (env.STRIPE_SECRET_KEY && now - (r.stripeSyncAt || 0) >= every) {
      try {
        const list = await stripe(env, "GET", "checkout/sessions", { limit: 100, created: { gte: Math.floor((Date.now() - 3 * 86400e3) / 1000) } });
        const orders = (list.data || []).map(paidOrder).filter(Boolean);
        const after = await callRoom(env, "orders/add", { orders, synced: true });
        r.orders = after.pending;
      } catch (e) {
        console.log(JSON.stringify({ ev: "stripe_sync_error", error: String(e.message || e) }));
      }
    }
    return json({ ok: true, orders: r.orders || [], ...(r.notices ? { notices: r.notices } : {}), ...(r.ads ? { ads: r.ads } : {}) });
  }

  // ランクを買えるか
  if (path === "/api/store/info" && request.method === "GET") {
    const s = await callRoom(env, "status");
    return json({
      ok: true,
      enabled: !!env.STRIPE_SECRET_KEY,
      test: String(env.STRIPE_SECRET_KEY || "").startsWith("sk_test_"),
      linked: !!(s.status && Date.now() - s.status.at < 10 * 60000),
      ranks: Object.values(SHOP_RANKS).map(r => ({ id: r.id, label: r.label, name: r.name, price: r.price })),
      upgradeDifference: UPGRADE_PAYS_DIFFERENCE,
    });
  }

  // プレイヤーがいるか・いまのランク
  if (path === "/api/store/check" && request.method === "GET") {
    const name = String(url.searchParams.get("name") || "").trim();
    if (!okName(name)) return json({ ok: false, error: "ゲーマータグを入れてください" });
    const p = await callRoom(env, "player", { name });
    if (!p.found) return json({ ok: true, found: false });
    return json({
      ok: true, found: true, name: p.name, rank: p.rank, rankLabel: RANK_LABEL[p.rank] || p.rank, pending: p.pending || null,
      prices: Object.fromEntries(Object.keys(SHOP_RANKS).map(id => [id, (RANK_LEVEL[p.rank] ?? 0) < SHOP_RANKS[id].level ? priceFor(id, p.rank) : null])),
    });
  }

  // 支払いページを作る
  if (path === "/api/store/checkout" && request.method === "POST") {
    if (!env.STRIPE_SECRET_KEY) return json({ ok: false, error: "ランクの購入はまだ準備中です" }, 503);
    let b = {};
    try { b = await request.json(); } catch (e) { b = {}; }
    const rank = String(b.rank || "");
    const name = String(b.name || "").trim();
    if (!SHOP_RANKS[rank]) return json({ ok: false, error: "そのランクは買えません" }, 400);
    if (!okName(name)) return json({ ok: false, error: "ゲーマータグを入れてください" }, 400);
    if (b.agree !== true) return json({ ok: false, error: "利用規約に同意してください" }, 400);
    const p = await callRoom(env, "player", { name });
    if (!p.found) return json({ ok: false, error: "そのゲーマータグの人は、まだサーバーに来たことがありません。一度サーバーに入ってから買ってください（つづりも確かめてください）" }, 404);
    const curLevel = RANK_LEVEL[p.rank] ?? 0;
    if (curLevel >= SHOP_RANKS[rank].level) return json({ ok: false, error: `${p.name} さんは、もう ${RANK_LABEL[p.rank] || p.rank} ランクです` }, 409);
    if (p.pending && (RANK_LEVEL[p.pending] ?? 0) >= SHOP_RANKS[rank].level) return json({ ok: false, error: "このランクは支払いが終わっていて、サーバーで付ける準備中です（サーバーに入ると付きます）" }, 409);
    const price = priceFor(rank, p.rank);
    const origin = pageOrigin(env, url);
    const r = SHOP_RANKS[rank];
    try {
      const s = await stripe(env, "POST", "checkout/sessions", {
        mode: "payment",
        locale: "ja",
        line_items: { 0: { quantity: 1, price_data: { currency: "jpy", unit_amount: price, product_data: {
          name: `仮面部鯖 ${r.name}${price !== r.price ? "（＋ランクから進化）" : ""}`,
          description: `Minecraft 統合版サーバー「仮面部鯖」のランク（ゲーマータグ: ${p.name}）。支払いのあと 1 分ほどでサーバーに付きます`,
        } } } },
        metadata: { mc_site: "server", mc_name: p.name, mc_rank: rank, mc_from: p.rank },
        payment_intent_data: { metadata: { mc_site: "server", mc_name: p.name, mc_rank: rank }, description: `仮面部鯖 ${r.name}（${p.name}）` },
        success_url: `${origin}/?paid={CHECKOUT_SESSION_ID}#store`,
        cancel_url: `${origin}/?canceled=1#store`,
        expires_at: Math.floor((Date.now() + PENDING_LIMIT_MS + 60000) / 1000),
      });
      await callRoom(env, "checkout", { id: s.id });
      return json({ ok: true, url: s.url });
    } catch (e) {
      console.log(JSON.stringify({ ev: "stripe_checkout_error", error: String(e.message || e) }));
      return json({ ok: false, error: "支払いページを作れませんでした。少し待ってからもう一度ためしてください" }, 502);
    }
  }

  // 支払いが終わったか（お礼の表示）
  if (path === "/api/store/session" && request.method === "GET") {
    const id = String(url.searchParams.get("id") || "");
    if (!/^cs_(test|live)_[A-Za-z0-9]{10,200}$/.test(id)) return json({ ok: false, error: "注文番号が変です" }, 400);
    if (!env.STRIPE_SECRET_KEY) return json({ ok: false, error: "準備中です" }, 503);
    try {
      const s = await stripe(env, "GET", `checkout/sessions/${id}`);
      const o = paidOrder(s);
      if (!o) return json({ ok: true, paid: false, status: s.status || "" });
      const r = await callRoom(env, "orders/add", { orders: [o] });
      const done = (r.done || []).includes(o.id);
      return json({ ok: true, paid: true, name: o.name, rank: o.rank, rankLabel: RANK_LABEL[o.rank], granted: done });
    } catch (e) {
      return json({ ok: false, error: e.status === 404 ? "その注文は見つかりません" : "確かめられませんでした" }, e.status === 404 ? 404 : 502);
    }
  }
  return null;
}

// ---------------------------------------------------------------------
//  Durable Object の中（GuildRoom.fetch の /mc/〜 から呼ぶ。storage は this.storage）
//   status  … { online, max, hub, pvp, mini, piero, queue, matches, pvpOpen, at }
//   players … 名前（小文字）→ [名前, ランク]（1000 人ずつに分けて入れる）
//   orders  … 注文番号 → { name, rank, amount, at, done }
// ---------------------------------------------------------------------
const CHUNK = 1000;
async function savePlayers(storage, list) {
  const entries = [];
  for (const x of Array.isArray(list) ? list : []) {
    if (!Array.isArray(x) || typeof x[0] !== "string") continue;
    const name = x[0].slice(0, 32);
    entries.push([nameKey(name), [name, String(x[1] || "default").slice(0, 16)]]);
  }
  const old = (await storage.get("players:n")) || 0;
  const n = Math.ceil(entries.length / CHUNK);
  const put = { "players:n": n };
  for (let i = 0; i < n; i++) put[`players:${i}`] = Object.fromEntries(entries.slice(i * CHUNK, (i + 1) * CHUNK));
  await storage.put(put);
  for (let i = n; i < old; i++) await storage.delete(`players:${i}`);
}
async function findPlayer(storage, name) {
  const k = nameKey(name);
  const n = (await storage.get("players:n")) || 0;
  for (let i = 0; i < n; i++) {
    const c = (await storage.get(`players:${i}`)) || {};
    if (c[k]) return { name: c[k][0], rank: c[k][1] };
  }
  return null;
}
const pendingOf = orders => Object.entries(orders).filter(([, o]) => !o.done).map(([id, o]) => ({ id, name: o.name, rank: o.rank, amount: o.amount }));

export async function mcRoom(storage, request) {
  const url = new URL(request.url);
  const p = url.pathname.replace(/^\/mc\//, "");
  let body = {};
  if (request.method === "POST") { try { body = await request.json(); } catch (e) { body = {}; } }
  const now = Date.now();

  if (p === "status") return json({ status: (await storage.get("status")) || null });

  // 管理者用ページ（src/mcadmin.js）
  if (p.startsWith("admin/")) return json(await adminRoom(storage, p.slice(6), body, now));

  if (p === "push") {
    const s = body.status && typeof body.status === "object" ? body.status : {};
    const num = v => (Number.isFinite(Number(v)) ? Math.max(0, Math.min(100000, Math.floor(Number(v)))) : 0);
    await storage.put("status", {
      online: num(s.online), max: num(s.max), hub: num(s.hub), pvp: num(s.pvp), mini: num(s.mini), piero: num(s.piero),
      queue: num(s.queue), matches: num(s.matches), pvpOpen: s.pvpOpen !== false, at: now,
    });
    if (Array.isArray(body.players)) await savePlayers(storage, body.players);
    const orders = (await storage.get("orders")) || {};
    let changed = false;
    for (const id of Array.isArray(body.done) ? body.done : []) {
      if (orders[id] && !orders[id].done) { orders[id].done = now; changed = true; }
    }
    if (changed) await storage.put("orders", orders);
    // 管理者用ページのお知らせ・宣伝（流し終わった物を記録して、まだの物を渡す）
    const admin = await adminOnPush(storage, body.notices, now);
    // Stripe に聞きに行くかは Worker が決める（いつ支払いページを作ったか・いつ聞いたか）
    return json({ ok: true, orders: pendingOf(orders), ...admin, lastCheckoutAt: (await storage.get("lastCheckoutAt")) || 0, stripeSyncAt: (await storage.get("stripeSyncAt")) || 0 });
  }

  if (p === "orders/add") {
    const orders = (await storage.get("orders")) || {};
    let changed = false;
    for (const o of Array.isArray(body.orders) ? body.orders : []) {
      if (!o || !o.id || orders[o.id]) continue;
      orders[o.id] = { name: String(o.name).slice(0, 32), rank: String(o.rank), amount: o.amount ?? null, at: now, done: 0 };
      changed = true;
    }
    if (changed) {
      // 古い（付け終わって 90 日たった）注文は消す
      for (const [id, o] of Object.entries(orders)) if (o.done && now - o.done > 90 * 86400e3) delete orders[id];
      await storage.put("orders", orders);
    }
    if (body.synced) await storage.put("stripeSyncAt", now);
    return json({ ok: true, pending: pendingOf(orders), done: Object.entries(orders).filter(([, o]) => o.done).map(([id]) => id) });
  }

  if (p === "player") {
    const pl = await findPlayer(storage, body.name);
    if (!pl) return json({ found: false });
    // 支払いが終わっていて、まだサーバーで付けていないランク
    const orders = (await storage.get("orders")) || {};
    let pending = null;
    for (const o of Object.values(orders)) {
      if (!o.done && nameKey(o.name) === nameKey(pl.name) && (RANK_LEVEL[o.rank] ?? 0) > (RANK_LEVEL[pending] ?? -1)) pending = o.rank;
    }
    return json({ found: true, name: pl.name, rank: pl.rank, pending });
  }

  if (p === "checkout") {
    await storage.put("lastCheckoutAt", now);
    return json({ ok: true });
  }

  return json({ ok: false, error: "not found" }, 404);
}
