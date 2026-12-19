// =====================================================================
//  仮面部鯖の管理者用ページ（server.m-ayosaba.com/admin）の API
//   ・管理者（10 人まで）が名前とパスワードで入って、ゲームのチャットと Discord のログへお知らせを流す・宣伝の文と間隔を変える
//   ・流すのはサーバー（VPS の管理プログラム）。サーバーは 10 秒ごとに /api/mc/push を送ってくるので、その返事で渡す。
//     流し終わったら次の push で知らせてくる（ページに「届きました」と出る）。15 分たっても受け取られない物は流さない
//   ・いちばん最初の管理者（オーナー）は、サーバーの合言葉（シークレット SERVER_KEY。サーバーの PC で node tools/site-key.mjs）で作る。
//     ほかの管理者はオーナーがこのページで足す（最初のパスワードはオーナーが決めて本人に伝え、本人があとで自分で変える）。
//     オーナーがパスワードを忘れた時も、合言葉でパスワードを決め直せる
//   ・パスワードは PBKDF2-SHA256（10 万回・人ごとにちがう塩）にしてから入れる。本物のパスワードはどこにも残らない
//   ・入室の印は Cookie（HttpOnly・SameSite=Strict・https では __Host-）。中身は長いランダムな文字で、部屋にはそのハッシュだけを入れる
//   ・総当たりよけ：同じ名前で 5 回まちがえたら 15 分、同じ IP から 1 時間に 10 回まちがえたら 1 時間、入れない
//
//   API（JSON。POST はこのサイトのページからだけ受け付ける）
//     GET  /api/mc/admin/state     … 管理者がもういるか・いま入っているか
//     POST /api/mc/admin/setup     … { key, name, password } オーナーを作る（その名前の人がもういれば、パスワードを決め直す）
//     POST /api/mc/admin/login     … { name, password }
//     POST /api/mc/admin/logout
//     GET  /api/mc/admin/data      … 管理者の一覧・送ったお知らせ・宣伝の設定・サーバーとのつながり
//     POST /api/mc/admin/send      … { kind, text, from, to:{ game, title, sound, discord }, servers:[hub|pvp|mini|piero] }
//     POST /api/mc/admin/ads       … { enabled, intervalMinutes, mode, servers, messages }
//     POST /api/mc/admin/adnow     … { index } 宣伝を今すぐ 1 回流す
//     POST /api/mc/admin/password  … { old, password } 自分のパスワードを変える
//     POST /api/mc/admin/users     … オーナーだけ { op: add | remove | reset | owner, name, password, owner }
//   データは mcserver.js と同じ Durable Object の部屋（"__mcserver__"）の admin:〜 に入れる
//  制作: MaYo (mayo01297)  二次配布禁止
// =====================================================================

const enc = new TextEncoder();
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
const fromHex = h => new Uint8Array((String(h).match(/../g) || []).map(x => parseInt(x, 16)));
const rand = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha = async t => hex(await crypto.subtle.digest("SHA-256", enc.encode(String(t))));

export const ADMIN_MAX = 10;
export const SESSION_MS = 7 * 86400e3;          // 入室の印は 7 日
export const NOTICE_TTL_MS = 15 * 60e3;         // これより長く受け取られないお知らせは流さない
const ITER = 100000;                            // PBKDF2 の回数（Workers の上限）
const NOTICE_KEEP = 100;                        // おぼえておくお知らせの数
const LOGIN_FAILS = 5, LOCK_MS = 15 * 60e3;
const IP_FAILS = 10, IP_WINDOW_MS = 3600e3;
const SEND_PER_MIN = 6;                         // 1 人が 1 分に送れるお知らせの数（押しまちがいの連打よけ）

/** ログの種類（color = ゲームの色の記号、icon = Discord のしるし、title / sound = 画面の大きな文字・音を最初からつけるか） */
export const NOTICE_KINDS = [
  { id: "info", label: "お知らせ", color: "§e", icon: "📢" },
  { id: "important", label: "重要", color: "§c", icon: "⚠️", title: true, sound: true },
  { id: "restart", label: "再起動", color: "§c", icon: "🔄", title: true, sound: true },
  { id: "maint", label: "メンテナンス", color: "§6", icon: "🛠️", title: true, sound: true },
  { id: "event", label: "イベント", color: "§d", icon: "🎉", sound: true },
  { id: "update", label: "アップデート", color: "§b", icon: "✨" },
  { id: "warn", label: "注意", color: "§6", icon: "🚨" },
  { id: "recruit", label: "募集", color: "§a", icon: "📣" },
];
/** 流す先のサーバーの種類（サーバーの役割の名前と同じ） */
export const SERVER_ROLES = [
  { id: "hub", label: "ハブ" }, { id: "pvp", label: "PvP練習所" }, { id: "mini", label: "ミニピエロ" }, { id: "piero", label: "通常ピエロ" },
];
const ROLE_IDS = SERVER_ROLES.map(r => r.id);
/** 宣伝の最初の形（サーバーの config/network.json の ads と同じ） */
export const DEFAULT_ADS = {
  enabled: true, intervalMinutes: 5, mode: "rotate", servers: [],
  messages: ["§9§l[Discord]§r §f仮面部鯖の Discord サーバーに参加しよう！ §7お知らせ・イベント・ランクの相談はこちら\n§b§l→ discord.gg/mdzTpuqpYd"],
};

const uname = n => String(n ?? "").trim().replace(/\s+/g, " ");
const ukey = n => uname(n).toLowerCase();
export function okAdminName(n) {
  const t = uname(n);
  return [...t].length >= 1 && [...t].length <= 20 && !/[\u0000-\u001f\u007f<>"'`\\§&]/.test(t);
}
const okPassword = p => typeof p === "string" && p.length >= 8 && p.length <= 128;

/** ゲームに出す文：改行は残してほかの制御文字を外す。&e のような書き方は §e に（マイクラの色の記号） */
export function gameText(t, max = 400) {
  return String(t ?? "").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "")
    .replace(/&([0-9a-v])/g, "§$1").replace(/\n{3,}/g, "\n\n").trim().slice(0, max).replace(/§$/, "");
}
const plainLen = t => [...String(t).replace(/§./g, "").trim()].length;
const cleanRoles = v => [...new Set((Array.isArray(v) ? v : []).filter(r => ROLE_IDS.includes(r)))];
const num = v => (Number.isFinite(Number(v)) ? Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, Math.floor(Number(v)))) : 0); // 時刻（ミリ秒）も入るので大きくてよい

/** 宣伝の設定をそろえる（だめな時は { error }） */
export function cleanAds(b) {
  const msgs = (Array.isArray(b?.messages) ? b.messages : []).map(m => gameText(m, 400)).filter(m => plainLen(m) > 0);
  if (msgs.length > 10) return { error: "宣伝の文は 10 個までです" };
  const min = Number(b?.intervalMinutes);
  if (!Number.isFinite(min) || min < 1 || min > 120) return { error: "間隔は 1〜120 分にしてください" };
  if (b?.enabled !== false && !msgs.length) return { error: "宣伝の文を 1 つ以上書いてください（流さない時は「流す」を切ってください）" };
  return { enabled: b?.enabled !== false, intervalMinutes: Math.round(min), mode: b?.mode === "random" ? "random" : "rotate", servers: cleanRoles(b?.servers), messages: msgs };
}

async function pwHash(pw, salt, iter = ITER) {
  const k = await crypto.subtle.importKey("raw", enc.encode(String(pw)), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: fromHex(salt), iterations: iter }, k, 256));
}
function sameHex(a, b) {
  const x = String(a), y = String(b);
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x.charCodeAt(i) || 0) ^ (y.charCodeAt(i) || 0);
  return d === 0 && x.length > 0;
}
async function makeUser(pw, extra) {
  const salt = rand(16);
  return { ...extra, salt, iter: ITER, hash: await pwHash(pw, salt), fails: 0, lockUntil: 0 };
}
const pubUser = u => ({ name: u.name, owner: !!u.owner, lastLogin: u.lastLogin || 0, created: u.created || 0, by: u.by || "" });
const pubNotice = n => ({
  id: n.id, kind: n.kind, label: n.label, color: n.color, icon: n.icon, text: n.text, from: n.from, by: n.by, to: n.to,
  servers: n.servers, ad: !!n.ad, at: n.at, status: n.status, doneAt: n.doneAt || 0, result: n.result || null,
});

// ---------------------------------------------------------------------
//  Durable Object の中（mcserver.js の mcRoom が /mc/admin/〜 をここへ渡す）
//   storage: admin:users … 名前（小文字）→ { name, owner, salt, iter, hash, fails, lockUntil, created, by, lastLogin, pwAt }
//            admin:sess:<印のハッシュ> → { key, exp, at }
//            admin:ip:<IP のハッシュ> → { n, first }（まちがえた回数）
//            admin:notices … お知らせ（新しい物が後ろ。100 個まで）
//            admin:ads … サイトで決めた宣伝（ver = 決めた時刻）／ admin:vps … サーバーが知らせてきた、いまの宣伝の様子
// ---------------------------------------------------------------------
const getUsers = async storage => (await storage.get("admin:users")) || {};
const getNotices = async storage => (await storage.get("admin:notices")) || [];

async function sessionOf(storage, token, now) {
  if (!/^[0-9a-f]{64}$/.test(String(token || ""))) return null;
  const sk = "admin:sess:" + await sha(token);
  const s = await storage.get(sk);
  if (!s) return null;
  if (s.exp < now) { await storage.delete(sk); return null; }
  const users = await getUsers(storage);
  const u = users[s.key];
  if (!u) { await storage.delete(sk); return null; }
  return { sk, key: s.key, u, users };
}
async function newSession(storage, key, now) {
  const token = rand(32);
  await storage.put("admin:sess:" + await sha(token), { key, exp: now + SESSION_MS, at: now });
  return token;
}
/** 入室の印を消す（key の人の物だけ・keep は残す）。ついでに切れた印も消す */
async function dropSessions(storage, key, now, keep = "") {
  const list = await storage.list({ prefix: "admin:sess:" });
  const del = [];
  for (const [k, s] of list) if (k !== keep && ((key && s?.key === key) || !s || s.exp < now)) del.push(k);
  for (let i = 0; i < del.length; i += 128) await storage.delete(del.slice(i, i + 128));
}
async function ipBlocked(storage, ip, now) {
  const r = await storage.get("admin:ip:" + ip);
  return !!(r && now - r.first < IP_WINDOW_MS && r.n >= IP_FAILS);
}
async function ipFail(storage, ip, now) {
  let r = await storage.get("admin:ip:" + ip);
  if (!r || now - r.first >= IP_WINDOW_MS) r = { n: 0, first: now };
  r.n++;
  await storage.put("admin:ip:" + ip, r);
}
const BLOCKED = "何回もまちがえたので、しばらく入れません。1 時間ほど待ってから、もう一度ためしてください";

/** 管理者の API の中身。返すのは { status, data, session?, clear? }（Cookie は Worker が付ける） */
export async function adminRoom(storage, op, req, now = Date.now()) {
  const body = req && typeof req.body === "object" && req.body ? req.body : {};
  const ip = String(req?.ip || "local").slice(0, 40);
  const out = (status, data, extra = {}) => ({ status, data, ...extra });

  if (op === "state") {
    const users = await getUsers(storage);
    const me = await sessionOf(storage, req.token, now);
    return out(200, { ok: true, hasUsers: Object.keys(users).length > 0, me: me ? pubUser(me.u) : null });
  }

  if (op === "setup") {
    if (await ipBlocked(storage, ip, now)) return out(429, { ok: false, error: BLOCKED });
    if (!req.keyOk) { await ipFail(storage, ip, now); return out(401, { ok: false, error: "サーバーの合言葉が違います" }); }
    const name = uname(body.name);
    if (!okAdminName(name)) return out(400, { ok: false, error: "名前は 1〜20 文字にしてください（< > \" ' ` \\ § & は使えません）" });
    if (!okPassword(body.password)) return out(400, { ok: false, error: "パスワードは 8〜128 文字にしてください" });
    const users = await getUsers(storage);
    const key = ukey(name);
    const prev = users[key];
    if (!prev && Object.keys(users).length >= ADMIN_MAX) return out(400, { ok: false, error: `管理者は ${ADMIN_MAX} 人までです` });
    users[key] = await makeUser(body.password, { ...(prev || {}), name: prev?.name || name, owner: true, created: prev?.created || now, by: prev?.by || "サーバーの合言葉", pwAt: now, lastLogin: now });
    await storage.put("admin:users", users);
    await dropSessions(storage, key, now);
    return out(200, { ok: true, created: !prev, me: pubUser(users[key]) }, { session: await newSession(storage, key, now) });
  }

  if (op === "login") {
    if (await ipBlocked(storage, ip, now)) return out(429, { ok: false, error: BLOCKED });
    const users = await getUsers(storage);
    const key = ukey(body.name);
    const u = users[key];
    const pw = typeof body.password === "string" ? body.password.slice(0, 200) : "";
    if (u && u.lockUntil > now) return out(429, { ok: false, error: `この名前は、まちがいが続いたので、あと ${Math.ceil((u.lockUntil - now) / 60000)} 分ほど入れません` });
    // 名前が無い時も同じだけ計算する（かかった時間で、その名前の管理者がいるかを知られないように）
    const h = await pwHash(pw || "-", u ? u.salt : "00".repeat(16), u ? u.iter : ITER);
    if (!u || !pw || !sameHex(h, u.hash)) {
      await ipFail(storage, ip, now);
      if (u) {
        u.fails = (u.fails || 0) + 1;
        if (u.fails >= LOGIN_FAILS) { u.fails = 0; u.lockUntil = now + LOCK_MS; }
        await storage.put("admin:users", users);
      }
      return out(401, { ok: false, error: "名前かパスワードが違います" });
    }
    u.fails = 0; u.lockUntil = 0; u.lastLogin = now;
    await storage.put("admin:users", users);
    await dropSessions(storage, "", now); // 切れた印の片づけ
    return out(200, { ok: true, me: pubUser(u) }, { session: await newSession(storage, key, now) });
  }

  if (op === "logout") {
    const me = await sessionOf(storage, req.token, now);
    if (me) await storage.delete(me.sk);
    return out(200, { ok: true }, { clear: true });
  }

  // ここから下は、入っている人だけ
  const me = await sessionOf(storage, req.token, now);
  if (!me) return out(401, { ok: false, error: "もう一度ログインしてください", login: true }, { clear: !!req.token });

  if (op === "data") {
    const notices = await getNotices(storage);
    return out(200, {
      ok: true, now, me: pubUser(me.u),
      users: Object.values(me.users).map(pubUser).sort((a, b) => (b.owner - a.owner) || a.created - b.created),
      notices: notices.slice(-40).reverse().map(pubNotice),
      ads: (await storage.get("admin:ads")) || null,
      vps: (await storage.get("admin:vps")) || null,
      status: (await storage.get("status")) || null,
      kinds: NOTICE_KINDS, roles: SERVER_ROLES, defaultAds: DEFAULT_ADS, ttl: NOTICE_TTL_MS,
    });
  }

  if (op === "send") {
    const kind = NOTICE_KINDS.find(k => k.id === body.kind) || NOTICE_KINDS[0];
    const text = gameText(body.text, 400);
    if (!plainLen(text)) return out(400, { ok: false, error: "内容を書いてください" });
    const from = uname(body.from).replace(/[\u0000-\u001f\u007f§]/g, "").slice(0, 24) || me.u.name;
    const t = body.to && typeof body.to === "object" ? body.to : {};
    const to = { game: t.game !== false, title: !!t.title, sound: !!t.sound, discord: t.discord !== false };
    if (!to.game && !to.discord) return out(400, { ok: false, error: "送る先を 1 つ以上えらんでください" });
    const notices = await getNotices(storage);
    if (notices.filter(n => n.by === me.u.name && now - n.at < 60e3).length >= SEND_PER_MIN) return out(429, { ok: false, error: "送りすぎです。1 分ほど待ってください" });
    const n = { id: rand(8), kind: kind.id, label: kind.label, color: kind.color, icon: kind.icon, text, from, by: me.u.name, to, servers: cleanRoles(body.servers), at: now, status: "wait" };
    notices.push(n);
    await storage.put("admin:notices", notices.slice(-NOTICE_KEEP));
    return out(200, { ok: true, notice: pubNotice(n) });
  }

  if (op === "ads") {
    const a = cleanAds(body);
    if (a.error) return out(400, { ok: false, error: a.error });
    const prev = await storage.get("admin:ads");
    const saved = { ...a, ver: Math.max(now, (prev?.ver || 0) + 1), by: me.u.name, at: now };
    await storage.put("admin:ads", saved);
    return out(200, { ok: true, ads: saved });
  }

  if (op === "adnow") {
    const a = (await storage.get("admin:ads")) || (await storage.get("admin:vps"))?.ads || DEFAULT_ADS;
    const i = Number.isInteger(body.index) ? body.index : 0;
    const text = gameText(a.messages?.[i], 400);
    if (!plainLen(text)) return out(400, { ok: false, error: "その宣伝の文がありません（先に保存してください）" });
    const notices = await getNotices(storage);
    if (notices.filter(n => n.by === me.u.name && now - n.at < 60e3).length >= SEND_PER_MIN) return out(429, { ok: false, error: "送りすぎです。1 分ほど待ってください" });
    const n = { id: rand(8), kind: "ad", label: "宣伝", color: "§9", icon: "📣", text, from: "", by: me.u.name, to: { game: true, title: false, sound: false, discord: false }, servers: cleanRoles(a.servers), ad: true, at: now, status: "wait" };
    notices.push(n);
    await storage.put("admin:notices", notices.slice(-NOTICE_KEEP));
    return out(200, { ok: true, notice: pubNotice(n) });
  }

  if (op === "password") {
    const old = typeof body.old === "string" ? body.old.slice(0, 200) : "";
    if (!old || !sameHex(await pwHash(old, me.u.salt, me.u.iter), me.u.hash)) return out(401, { ok: false, error: "いまのパスワードが違います" });
    if (!okPassword(body.password)) return out(400, { ok: false, error: "新しいパスワードは 8〜128 文字にしてください" });
    me.users[me.key] = await makeUser(body.password, { ...me.u, pwAt: now });
    await storage.put("admin:users", me.users);
    await dropSessions(storage, me.key, now, me.sk); // ほかの端末の印は消す（いま使っている印は残す）
    return out(200, { ok: true });
  }

  if (op === "users") {
    if (!me.u.owner) return out(403, { ok: false, error: "これはオーナーだけができます" });
    const users = me.users;
    const name = uname(body.name);
    const key = ukey(name);
    const target = users[key];
    const list = () => Object.values(users).map(pubUser).sort((a, b) => (b.owner - a.owner) || a.created - b.created);
    if (body.op === "add") {
      if (!okAdminName(name)) return out(400, { ok: false, error: "名前は 1〜20 文字にしてください（< > \" ' ` \\ § & は使えません）" });
      if (target) return out(409, { ok: false, error: "その名前の管理者はもういます" });
      if (Object.keys(users).length >= ADMIN_MAX) return out(400, { ok: false, error: `管理者は ${ADMIN_MAX} 人までです` });
      if (!okPassword(body.password)) return out(400, { ok: false, error: "最初のパスワードは 8〜128 文字にしてください" });
      users[key] = await makeUser(body.password, { name, owner: body.owner === true, created: now, by: me.u.name, pwAt: now, lastLogin: 0 });
      await storage.put("admin:users", users);
      return out(200, { ok: true, users: list() });
    }
    if (!target) return out(404, { ok: false, error: "その名前の管理者はいません" });
    if (key === me.key && body.op !== "reset") return out(400, { ok: false, error: "自分自身にはできません" });
    if (body.op === "remove") {
      delete users[key];
      await storage.put("admin:users", users);
      await dropSessions(storage, key, now);
      return out(200, { ok: true, users: list() });
    }
    if (body.op === "reset") {
      if (key === me.key) return out(400, { ok: false, error: "自分のパスワードは「自分のパスワード」から変えてください" });
      if (!okPassword(body.password)) return out(400, { ok: false, error: "新しいパスワードは 8〜128 文字にしてください" });
      users[key] = await makeUser(body.password, { ...target, pwAt: now });
      await storage.put("admin:users", users);
      await dropSessions(storage, key, now);
      return out(200, { ok: true, users: list() });
    }
    if (body.op === "owner") {
      target.owner = body.owner === true;
      await storage.put("admin:users", users);
      return out(200, { ok: true, users: list() });
    }
    return out(400, { ok: false, error: "わからない操作です" });
  }

  return out(404, { ok: false, error: "not found" });
}

/**
 * サーバーからの push（mcRoom の push から呼ぶ）
 *   nb = { done:[{ id, servers, players, stale? }], adsVer, ads:{ いまの宣伝の様子 } }（古いサーバーは送ってこない → 何もしない）
 *   返事：まだ流していないお知らせ（age = 書いてから何ミリ秒）と、サーバーの知らない宣伝の設定
 */
export async function adminOnPush(storage, nb, now = Date.now()) {
  if (!nb || typeof nb !== "object") return {};
  const notices = await getNotices(storage);
  let changed = false;
  for (const d of Array.isArray(nb.done) ? nb.done : []) {
    const n = notices.find(x => x.id === d?.id);
    if (!n || n.status !== "wait") continue;
    n.status = d.stale ? "expired" : "done";
    n.doneAt = now;
    n.result = { servers: num(d.servers), players: num(d.players) };
    changed = true;
  }
  for (const n of notices) if (n.status === "wait" && now - n.at > NOTICE_TTL_MS) { n.status = "expired"; n.doneAt = now; changed = true; }
  if (changed) await storage.put("admin:notices", notices);
  if (nb.ads && typeof nb.ads === "object") {
    const a = nb.ads;
    await storage.put("admin:vps", {
      at: now,
      ads: {
        ver: num(a.ver), enabled: !!a.enabled, intervalMinutes: num(a.intervalMinutes), mode: a.mode === "random" ? "random" : "rotate",
        servers: cleanRoles(a.servers), messages: (Array.isArray(a.messages) ? a.messages : []).slice(0, 10).map(m => gameText(m, 400)),
        lastAt: num(a.lastAt), nextAt: num(a.nextAt), sent: num(a.sent),
      },
    });
  }
  const res = {
    notices: notices.filter(n => n.status === "wait").map(n => ({
      id: n.id, kind: n.kind, label: n.label, color: n.color, icon: n.icon, text: n.text, from: n.from, by: n.by,
      to: n.to, servers: n.servers, ad: !!n.ad, age: now - n.at,
    })),
  };
  const ads = await storage.get("admin:ads");
  if (ads && Number(nb.adsVer) !== ads.ver) res.ads = ads;
  return res;
}

// ---------------------------------------------------------------------
//  Worker（mcserver.js の handleMcApi が /api/mc/admin/〜 をここへ渡す。env はシークレットの空白を取った物）
// ---------------------------------------------------------------------
const OPS_GET = new Set(["state", "data"]);
const OPS_POST = new Set(["setup", "login", "logout", "send", "ads", "adnow", "password", "users"]);
const adminJson = (data, status = 200, extra = {}) => new Response(JSON.stringify(data), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex", ...extra },
});
function readCookie(request, name) {
  for (const part of String(request.headers.get("Cookie") || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return "";
}
const isHttps = (request, url) => url.protocol === "https:" || (request.headers.get("X-Forwarded-Proto") || "").toLowerCase() === "https";
export const adminCookieName = secure => (secure ? "__Host-mayo_admin" : "mayo_admin");
const cleanKey = v => String(v ?? "").replace(/[\s\u3000\u200b-\u200d\ufeff]+/g, "").replace(/^["'「『]+|["'」』]+$/g, "");
async function sameKey(a, b) {
  const [x, y] = await Promise.all([a, b].map(v => crypto.subtle.digest("SHA-256", enc.encode(String(v)))));
  return sameHex(hex(x), hex(y)) && String(a).length > 0 && String(b).length > 0;
}

export async function handleAdminApi(request, env, url, path) {
  const op = path.slice("/api/mc/admin/".length);
  if (!OPS_GET.has(op) && !OPS_POST.has(op)) return adminJson({ ok: false, error: "not found" }, 404);
  if (request.method !== (OPS_GET.has(op) ? "GET" : "POST")) return adminJson({ ok: false, error: "method not allowed" }, 405);
  let body = {};
  if (request.method === "POST") {
    // ほかのサイトから送らせない（Cookie は SameSite=Strict でもあるが、念のため）
    const origin = request.headers.get("Origin");
    if (origin !== null && origin !== url.origin) return adminJson({ ok: false, error: "このページからだけ使えます" }, 403);
    if (!/^application\/json\b/i.test(request.headers.get("Content-Type") || "")) return adminJson({ ok: false, error: "JSON で送ってください" }, 415);
    const t = await request.text();
    if (t.length > 32768) return adminJson({ ok: false, error: "長すぎます" }, 413);
    try { body = t ? JSON.parse(t) : {}; } catch (e) { return adminJson({ ok: false, error: "JSON ではありません" }, 400); }
    if (!body || typeof body !== "object" || Array.isArray(body)) body = {};
  }
  if (op === "setup" && !env.SERVER_KEY) return adminJson({ ok: false, error: "サイトにシークレット SERVER_KEY が入っていません" }, 503);
  const secure = isHttps(request, url);
  const cookie = adminCookieName(secure);
  const token = readCookie(request, cookie);
  const ipRaw = request.headers.get("CF-Connecting-IP") || request.headers.get("X-Real-IP") || "local";
  const ip = (await sha("mcadmin:" + ipRaw)).slice(0, 24);
  const keyOk = op === "setup" ? await sameKey(cleanKey(body.key), env.SERVER_KEY) : false;
  if (op === "setup") delete body.key;
  const stub = env.GUILD.get(env.GUILD.idFromName("__mcserver__"));
  const r = await stub.fetch("https://room/mc/admin/" + op, { method: "POST", body: JSON.stringify({ token, ip, keyOk, body }) });
  const res = await r.json();
  const attrs = `Path=/; HttpOnly; SameSite=Strict${secure ? "; Secure" : ""}`;
  const extra = {};
  if (res.session) extra["Set-Cookie"] = `${cookie}=${res.session}; Max-Age=${Math.floor(SESSION_MS / 1000)}; ${attrs}`;
  else if (res.clear) extra["Set-Cookie"] = `${cookie}=; Max-Age=0; ${attrs}`;
  return adminJson(res.data || { ok: false }, res.status || 500, extra);
}
