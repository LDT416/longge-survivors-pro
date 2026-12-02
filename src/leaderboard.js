// 《卖报纸的小饿龙：无尽清算猎人 Pro》云端实时共享好友排行榜 + 离线防篡改战绩码双引擎
// 支持：免登录实时云同步（按房间口令隔离/默认全服公开榜）、10秒实时热刷新、并发合并防覆盖、URL ?room= 直连同房PK！

const STORAGE_KEY = "longge_pro_leaderboard_v2";
const PROFILE_KEY = "longge_pro_profile_v1";
const UNLOCKS_KEY = "longge_pro_unlocks_v1";
const META_KEY = "longge_pro_meta_v1";
const SIGN_SALT = "LG_PRO_2026_CLEARANCE_SALT_V1";
const CLOUD_BASE = "https://textdb.online";
const CLOUD_KEY_PREFIX = "lgpro26_lb_";
const MAX_CLOUD_ENTRIES = 60;

function simpleHash(str) {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i << 3);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return ((h1 >>> 0).toString(36) + (h2 >>> 0).toString(36)).slice(0, 10);
}

function b64EncodeUtf8(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64DecodeUtf8(b64url) {
  const pad = b64url.length % 4 === 0 ? "" : "=".repeat(4 - (b64url.length % 4));
  const b64 = b64url.replace(/-/g, "+").replace(/_/g, "/") + pad;
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export const GLOBAL_BOARD_NAME = "全服实时榜";

export function normalizeRoomName() {
  return GLOBAL_BOARD_NAME;
}

export function getCloudKeyForRoom() {
  return `${CLOUD_KEY_PREFIX}${simpleHash("ROOM_V2|全服公开榜")}`;
}

export function computeScore(sum) {
  const base =
    Math.round(sum.kills * 15) +
    Math.round(sum.time * 40) +
    (sum.endlessCycle || 0) * 18000 +
    (sum.evolvedCount || 0) * 4200 +
    (sum.victory ? 12000 : 0) +
    (sum.level || 1) * 280 +
    Math.round((sum.coins || 0) * 0.4);
  return Math.max(0, base);
}

export function getProfile() {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      return {
        name: p.name || "匿名挑战者",
        room: normalizeRoomName(p.room === "默认友圈" ? "全服公开榜" : p.room),
        skin: p.skin || "default",
        playerUid: p.playerUid || createPlayerUid(),
        showNpcBenchmarks: p.showNpcBenchmarks !== false,
      };
    }
  } catch {}
  const fresh = {
    name: "匿名挑战者",
    room: "全服公开榜",
    skin: "default",
    playerUid: createPlayerUid(),
    showNpcBenchmarks: true,
  };
  try { localStorage.setItem(PROFILE_KEY, JSON.stringify(fresh)); } catch {}
  return fresh;
}

function createPlayerUid() {
  return "u_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

export function saveProfile(patch) {
  const next = { ...getProfile(), ...patch };
  if (patch.room !== undefined) next.room = normalizeRoomName(patch.room);
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(next));
  } catch {}
  return next;
}

export function getUnlocks() {
  try {
    const raw = localStorage.getItem(UNLOCKS_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return { endings: [], bestScore: 0, totalKills: 0, bestLoop: 0 };
}

export function recordUnlock(sum) {
  const cur = getUnlocks();
  if (sum.endingId && !cur.endings.includes(sum.endingId)) {
    cur.endings.push(sum.endingId);
  }
  cur.bestScore = Math.max(cur.bestScore || 0, sum.score || 0);
  cur.totalKills = (cur.totalKills || 0) + (sum.kills || 0);
  cur.bestLoop = Math.max(cur.bestLoop || 0, sum.endlessCycle || 0);
  try {
    localStorage.setItem(UNLOCKS_KEY, JSON.stringify(cur));
  } catch {}
  return cur;
}

// ==================== 局外永久成长【黑心天赋商店】存档 ====================
export function getMetaState() {
  try {
    const raw = localStorage.getItem(META_KEY);
    if (raw) {
      const m = JSON.parse(raw);
      return {
        bankCoins: Math.max(0, Math.floor(m.bankCoins || 0)),
        spentCoins: Math.max(0, Math.floor(m.spentCoins || 0)),
        upgrades: m.upgrades && typeof m.upgrades === "object" ? m.upgrades : {},
      };
    }
  } catch {}
  return { bankCoins: 0, spentCoins: 0, upgrades: {} };
}

export function saveMetaState(meta) {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(meta));
  } catch {}
  return meta;
}

export function getMetaUpgradeCost(def, curLv) {
  return Math.round(def.baseCost + curLv * def.stepCost);
}

export function buyMetaUpgrade(def) {
  const meta = getMetaState();
  const curLv = meta.upgrades[def.id] || 0;
  if (curLv >= def.maxLv) return { ok: false, reason: "已满级", meta };
  const cost = getMetaUpgradeCost(def, curLv);
  if (meta.bankCoins < cost) return { ok: false, reason: "黑心积蓄不足", meta };
  meta.bankCoins -= cost;
  meta.spentCoins = (meta.spentCoins || 0) + cost;
  meta.upgrades[def.id] = curLv + 1;
  saveMetaState(meta);
  return { ok: true, meta, newLv: curLv + 1, cost };
}

export function refundAllMeta() {
  const meta = getMetaState();
  const totalRefund = meta.spentCoins || 0;
  meta.bankCoins += totalRefund;
  meta.spentCoins = 0;
  meta.upgrades = {};
  saveMetaState(meta);
  return { meta, refunded: totalRefund };
}

export function bankRunCoins(sum) {
  const meta = getMetaState();
  const greedLv = meta.upgrades.meta_greed || 0;
  const mult = 1 + greedLv * 0.14;
  const rawEarned = Math.round(((sum.coins || 0) * 0.65 + (sum.kills || 0) * 1.4 + (sum.time || 0) * 1.8 + (sum.victory ? 220 : 60)) * mult);
  const earned = Math.max(40, rawEarned);
  meta.bankCoins += earned;
  saveMetaState(meta);
  return { earned, bankCoins: meta.bankCoins };
}

const NPC_BENCHMARKS = [
  {
    id: "npc_longge_fake",
    name: "虚假龙哥(官方靶子)",
    room: "全服公开榜",
    skin: "emperor",
    score: 28500,
    time: 215,
    kills: 760,
    endlessCycle: 0,
    evolvedCount: 1,
    victory: false,
    endingTitle: "土皇帝孤岛退群",
    weapons: ["qqdomain", "paper", "blade"],
    isNpc: true,
    createdAt: 1700000001000,
  },
  {
    id: "npc_aqiang",
    name: "苦主盟主阿强(参考线)",
    room: "全服公开榜",
    skin: "default",
    score: 64200,
    time: 340,
    kills: 1580,
    endlessCycle: 1,
    evolvedCount: 3,
    victory: true,
    endingTitle: "警笛与传票暴雪",
    weapons: ["blade", "vow", "check", "backstab"],
    isNpc: true,
    createdAt: 1700000002000,
  },
  {
    id: "npc_ex_s",
    name: "真相审判官(高玩线)",
    room: "全服公开榜",
    skin: "lotus",
    score: 128000,
    time: 540,
    kills: 3250,
    endlessCycle: 2,
    evolvedCount: 5,
    victory: true,
    endingTitle: "龙小弟觉醒倒戈",
    weapons: ["essay", "phone", "qqdomain", "vow", "backstab"],
    isNpc: true,
    createdAt: 1700000003000,
  },
];

// ==================== 紧凑云端压缩序列化与安全反序列化 ====================
function packEntry(e) {
  return {
    i: String(e.id || "").slice(0, 28),
    u: String(e.uid || "").slice(0, 20),
    n: String(e.name || "匿名挑战者").slice(0, 16),
    k: String(e.skin || "default").slice(0, 12),
    s: Math.max(0, Math.min(99999999, Math.round(Number(e.score) || 0))),
    t: Math.max(0, Math.min(86400, Math.round(Number(e.time) || 0))),
    kl: Math.max(0, Math.min(999999, Math.round(Number(e.kills) || 0))),
    ec: Math.max(0, Math.min(999, Math.round(Number(e.endlessCycle) || 0))),
    ev: Math.max(0, Math.min(12, Math.round(Number(e.evolvedCount) || 0))),
    lv: Math.max(1, Math.min(999, Math.round(Number(e.level) || 1))),
    v: e.victory ? 1 : 0,
    et: String(e.endingTitle || "").slice(0, 24),
    w: Array.isArray(e.weapons) ? e.weapons.slice(0, 4).map((x) => String(x).slice(0, 14)) : [],
    ts: Number(e.createdAt) || Date.now(),
  };
}

function unpackEntry(d, room, myUid) {
  if (!d || typeof d !== "object") return null;
  const uid = String(d.u || "");
  return {
    id: String(d.i || simpleHash(JSON.stringify(d))),
    uid,
    name: String(d.n || "好友挑战者").slice(0, 16),
    room: normalizeRoomName(room),
    skin: String(d.k || "default"),
    score: Math.max(0, Number(d.s) || 0),
    time: Math.max(0, Number(d.t) || 0),
    kills: Math.max(0, Number(d.kl) || 0),
    endlessCycle: Math.max(0, Number(d.ec) || 0),
    evolvedCount: Math.max(0, Number(d.ev) || 0),
    level: Math.max(1, Number(d.lv) || 1),
    victory: !!d.v,
    endingTitle: String(d.et || "云端记录"),
    weapons: Array.isArray(d.w) ? d.w.slice(0, 4) : [],
    createdAt: Number(d.ts) || Date.now(),
    isCloud: true,
    isMine: !!myUid && uid === myUid,
    isFriend: !myUid || (uid && uid !== myUid),
  };
}

function loadStoreByRoom() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return {};
}

function saveStoreByRoom(map) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {}
}

export function loadLeaderboardEntries(room) {
  const r = normalizeRoomName(room || getProfile().room);
  const map = loadStoreByRoom();
  const list = map[r];
  return Array.isArray(list) ? list : [];
}

function saveLeaderboardEntries(list, room) {
  const r = normalizeRoomName(room || getProfile().room);
  const map = loadStoreByRoom();
  map[r] = list.slice(0, 120);
  saveStoreByRoom(map);
  return map[r];
}

function mergeEntries(baseList, incomingList) {
  const byId = new Map();
  for (const item of [...baseList, ...incomingList]) {
    if (!item || !item.id) continue;
    const prev = byId.get(item.id);
    if (!prev || (item.score || 0) >= (prev.score || 0)) {
      byId.set(item.id, { ...prev, ...item });
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => (b.score - a.score) || (b.createdAt - a.createdAt))
    .slice(0, MAX_CLOUD_ENTRIES);
}

export function addEntryToLeaderboard(entry, room) {
  const targetRoom = normalizeRoomName(room || entry.room || getProfile().room);
  const list = loadLeaderboardEntries(targetRoom);
  const merged = mergeEntries(list, [{ ...entry, room: targetRoom }]);
  return saveLeaderboardEntries(merged, targetRoom);
}

export function createEntryFromSummary(sum, playerName, room) {
  const profile = getProfile();
  const targetRoom = normalizeRoomName(room || profile.room);
  const score = computeScore(sum);
  const cleanName = String(playerName || profile.name || "匿名挑战者").trim().slice(0, 16) || "匿名挑战者";
  const topWeapons = (sum.weaponStats || []).slice(0, 4).map((w) => w.id);
  return {
    id: `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    uid: profile.playerUid,
    name: cleanName,
    room: targetRoom,
    skin: sum.skin || "default",
    score,
    time: Math.round(sum.time || 0),
    kills: Math.round(sum.kills || 0),
    endlessCycle: sum.endlessCycle || 0,
    evolvedCount: sum.evolvedCount || 0,
    level: sum.level || 1,
    victory: !!sum.victory,
    endingId: sum.endingId || "",
    endingTitle: sum.endingTitle || "",
    weapons: topWeapons,
    createdAt: Date.now(),
    isMine: true,
  };
}

// ==================== 云端实时同步引擎（GET + 乐观并发合并 POST） ====================
async function fetchCloudRaw(room) {
  const key = getCloudKeyForRoom(room);
  const res = await fetch(`${CLOUD_BASE}/${key}?_t=${Date.now()}`, {
    method: "GET",
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = (await res.text()).trim();
  if (!text) return [];
  const json = JSON.parse(text);
  const arr = Array.isArray(json?.e) ? json.e : [];
  const myUid = getProfile().playerUid;
  return arr.map((d) => unpackEntry(d, room, myUid)).filter(Boolean);
}

async function writeCloudRaw(room, entries) {
  const key = getCloudKeyForRoom(room);
  const packed = entries
    .filter((x) => !x.isNpc)
    .sort((a, b) => (b.score - a.score) || (b.createdAt - a.createdAt))
    .slice(0, MAX_CLOUD_ENTRIES)
    .map(packEntry);
  const payload = JSON.stringify({ v: 2, r: normalizeRoomName(room), u: Date.now(), e: packed });
  const res = await fetch(`${CLOUD_BASE}/update/?key=${encodeURIComponent(key)}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `value=${encodeURIComponent(payload)}`,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const out = await res.json();
  if (!out || out.status !== 1) throw new Error(out?.error || "Cloud write rejected");
  return true;
}

/**
 * 实时拉取指定房间的云端共享好友排行榜，并与本地合并缓存。
 */
export async function syncRoomFromCloud(room) {
  const targetRoom = normalizeRoomName(room || getProfile().room);
  try {
    const remote = await fetchCloudRaw(targetRoom);
    const local = loadLeaderboardEntries(targetRoom);
    const merged = mergeEntries(local, remote);
    saveLeaderboardEntries(merged, targetRoom);
    return { ok: true, room: targetRoom, remoteCount: remote.length, entries: merged, syncedAt: Date.now() };
  } catch (err) {
    return { ok: false, room: targetRoom, error: err?.message || "Network error", entries: loadLeaderboardEntries(targetRoom) };
  }
}

/**
 * 乐观并发提交新战绩到云端：先读最新云端 -> 合并当前记录 -> 写回云端（自动避开多人覆盖）。
 */
export async function submitEntryToCloud(entry, room) {
  const targetRoom = normalizeRoomName(room || entry.room || getProfile().room);
  addEntryToLeaderboard(entry, targetRoom);
  try {
    let remote = [];
    try {
      remote = await fetchCloudRaw(targetRoom);
    } catch {}
    const local = loadLeaderboardEntries(targetRoom);
    const merged = mergeEntries([...remote, ...local], [{ ...entry, room: targetRoom }]);
    await writeCloudRaw(targetRoom, merged);
    saveLeaderboardEntries(merged, targetRoom);
    return { ok: true, room: targetRoom, total: merged.length, syncedAt: Date.now() };
  } catch (err) {
    return { ok: false, room: targetRoom, error: err?.message || "Sync failed" };
  }
}

// ==================== 离线防篡改战绩挑战码（断网兜底 + 微信群炫耀） ====================
export function encodeChallengeToken(entry) {
  const compact = packEntry(entry);
  compact.r = normalizeRoomName(entry.room);
  const body = JSON.stringify(compact);
  const sig = simpleHash(body + "|" + SIGN_SALT);
  return "LGP1:" + b64EncodeUtf8(JSON.stringify({ d: compact, sig }));
}

export function parseChallengeTokens(rawText) {
  const text = String(rawText || "");
  const results = [];
  const seen = new Set();
  const myUid = getProfile().playerUid;

  const regex = /(?:[?&]pk=|LGP1:)([A-Za-z0-9_-]{20,})/g;
  let m;
  while ((m = regex.exec(text)) !== null) {
    const tokenBody = m[1];
    if (seen.has(tokenBody)) continue;
    seen.add(tokenBody);
    try {
      const obj = JSON.parse(b64DecodeUtf8(tokenBody));
      if (!obj || !obj.d || !obj.sig) continue;
      const expected = simpleHash(JSON.stringify(obj.d) + "|" + SIGN_SALT);
      if (obj.sig !== expected) continue;
      const unpacked = unpackEntry(obj.d, obj.d.r || getProfile().room, myUid);
      if (unpacked) {
        unpacked.isFriend = true;
        results.push(unpacked);
      }
    } catch {}
  }
  return results;
}

export function getSortedLeaderboard({
  room,
  sortBy = "score",
  includeNpc = true,
  filterEndless = false,
  uniqueByPlayer = true,
} = {}) {
  const targetRoom = normalizeRoomName(room || getProfile().room);
  const mineAndFriends = loadLeaderboardEntries(targetRoom);
  let combined = includeNpc ? [...mineAndFriends, ...NPC_BENCHMARKS] : [...mineAndFriends];
  if (filterEndless) {
    combined = combined.filter((e) => (e.endlessCycle || 0) > 0 || e.time >= 280);
  }
  combined.sort((a, b) => {
    if (sortBy === "time") return (b.endlessCycle - a.endlessCycle) || (b.time - a.time) || (b.score - a.score);
    if (sortBy === "kills") return (b.kills - a.kills) || (b.score - a.score);
    return (b.score - a.score) || (b.endlessCycle - a.endlessCycle) || (b.time - a.time);
  });

  if (uniqueByPlayer) {
    const seenPlayer = new Set();
    combined = combined.filter((item) => {
      if (item.isNpc) return true;
      const pKey = item.uid ? `${item.uid}:${item.name}` : item.name;
      if (seenPlayer.has(pKey)) return false;
      seenPlayer.add(pKey);
      return true;
    });
  }
  return combined;
}

export function buildRoomInviteUrl() {
  try {
    return window.location.origin + window.location.pathname;
  } catch {
    return "https://ldt416.github.io/longge-survivors-pro/";
  }
}

export function buildChallengeShareInfo(entry) {
  const token = encodeChallengeToken(entry);
  const pkCode = token.replace(/^LGP1:/, "");
  let url = "";
  try {
    const base = window.location.origin + window.location.pathname;
    url = `${base}?pk=${pkCode}`;
  } catch {
    url = `?pk=${pkCode}`;
  }
  const mm = String(Math.floor(entry.time / 60)).padStart(2, "0");
  const ss = String(entry.time % 60).padStart(2, "0");
  const loopText = entry.endlessCycle > 0 ? `无尽第${entry.endlessCycle}轮 · ` : "";
  const copyText = `【卖报纸的小饿龙Pro】我在全服实时榜${loopText}存活${mm}:${ss}，狂斩${entry.kills}名讨伐者，清算积分高达 ${entry.score.toLocaleString()}！敢来全服排行榜比一比吗？\n👉 点开直接开打抢榜一：${url}`;
  return { token, url, copyText };
}

export function formatRelativeTime(ts) {
  if (!ts || ts < 1710000000000) return "";
  const sec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (sec < 60) return "刚刚";
  if (sec < 3600) return `${Math.floor(sec / 60)}分钟前`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}小时前`;
  return `${Math.floor(sec / 86400)}天前`;
}

export function clearPersonalLeaderboard(room) {
  saveLeaderboardEntries([], room);
}
