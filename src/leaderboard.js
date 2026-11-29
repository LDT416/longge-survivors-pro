// 《卖报纸的小饿龙：无尽清算猎人 Pro》好友排行榜 + 战绩防篡改挑战码系统
// 支持：本地排行殿堂、URL ?pk= 挑战直连入榜、微信/QQ群战绩口令批量导入、多维度排行对比！

const STORAGE_KEY = "longge_pro_leaderboard_v1";
const PROFILE_KEY = "longge_pro_profile_v1";
const UNLOCKS_KEY = "longge_pro_unlocks_v1";
const SIGN_SALT = "LG_PRO_2026_CLEARANCE_SALT_V1";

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
    if (raw) return JSON.parse(raw);
  } catch {}
  return { name: "匿名挑战者", room: "默认友圈", skin: "default", showNpcBenchmarks: true };
}

export function saveProfile(patch) {
  const next = { ...getProfile(), ...patch };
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

const NPC_BENCHMARKS = [
  {
    id: "npc_longge_fake",
    name: "虚假龙哥(官方靶子)",
    room: "默认友圈",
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
    room: "默认友圈",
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
    room: "默认友圈",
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

export function loadLeaderboardEntries() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

function saveLeaderboardEntries(list) {
  const trimmed = list.slice(0, 120);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
  } catch {}
  return trimmed;
}

export function addEntryToLeaderboard(entry) {
  const list = loadLeaderboardEntries();
  const dedupIdx = list.findIndex((x) => x.id === entry.id);
  if (dedupIdx >= 0) {
    list[dedupIdx] = { ...list[dedupIdx], ...entry };
  } else {
    list.push(entry);
  }
  return saveLeaderboardEntries(list);
}

export function createEntryFromSummary(sum, playerName, room = "默认友圈") {
  const score = computeScore(sum);
  const cleanName = String(playerName || "匿名挑战者").trim().slice(0, 16) || "匿名挑战者";
  const topWeapons = (sum.weaponStats || []).slice(0, 4).map((w) => w.id);
  const payload = {
    id: `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    room: String(room || "默认友圈").trim().slice(0, 16),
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
  };
  return payload;
}

// 生成带有防篡改校验签名的好友战绩挑战码！
export function encodeChallengeToken(entry) {
  const compact = {
    i: entry.id,
    n: entry.name,
    r: entry.room || "默认友圈",
    k: entry.skin || "default",
    s: entry.score,
    t: entry.time,
    kl: entry.kills,
    ec: entry.endlessCycle || 0,
    ev: entry.evolvedCount || 0,
    lv: entry.level || 1,
    v: entry.victory ? 1 : 0,
    et: entry.endingTitle || "",
    w: entry.weapons || [],
    ts: entry.createdAt || Date.now(),
  };
  const body = JSON.stringify(compact);
  const sig = simpleHash(body + "|" + SIGN_SALT);
  return "LGP1:" + b64EncodeUtf8(JSON.stringify({ d: compact, sig }));
}

// 解析单条或多条好友挑战码/挑战链接（支持微信群聊天记录整段直接粘贴！）
export function parseChallengeTokens(rawText) {
  const text = String(rawText || "");
  const results = [];
  const seen = new Set();

  // 提取 URL ?pk=... 参数 或 LGP1:... 口令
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
      const d = obj.d;
      results.push({
        id: String(d.i || simpleHash(tokenBody)),
        name: String(d.n || "好友挑战者").slice(0, 16),
        room: String(d.r || "默认友圈").slice(0, 16),
        skin: d.k || "default",
        score: Number(d.s) || 0,
        time: Number(d.t) || 0,
        kills: Number(d.kl) || 0,
        endlessCycle: Number(d.ec) || 0,
        evolvedCount: Number(d.ev) || 0,
        level: Number(d.lv) || 1,
        victory: !!d.v,
        endingTitle: String(d.et || "好友挑战"),
        weapons: Array.isArray(d.w) ? d.w.slice(0, 5) : [],
        createdAt: Number(d.ts) || Date.now(),
        isFriend: true,
      });
    } catch {
      // Ignore malformed token
    }
  }
  return results;
}

export function getSortedLeaderboard({ sortBy = "score", includeNpc = true, filterEndless = false } = {}) {
  const mine = loadLeaderboardEntries();
  let combined = includeNpc ? [...mine, ...NPC_BENCHMARKS] : [...mine];
  if (filterEndless) {
    combined = combined.filter((e) => (e.endlessCycle || 0) > 0 || e.time >= 280);
  }
  combined.sort((a, b) => {
    if (sortBy === "time") return (b.endlessCycle - a.endlessCycle) || (b.time - a.time) || (b.score - a.score);
    if (sortBy === "kills") return (b.kills - a.kills) || (b.score - a.score);
    return (b.score - a.score) || (b.endlessCycle - a.endlessCycle) || (b.time - a.time);
  });
  return combined;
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
  const copyText = `【卖报纸的小饿龙Pro】我在${loopText}存活${mm}:${ss}，狂斩${entry.kills}名讨伐者，清算积分高达 ${entry.score.toLocaleString()}！敢不敢来排行榜比一比？\n👉 点链接自动入榜PK：${url}\n📋 或复制挑战码入榜：${token}`;
  return { token, url, copyText };
}

export function clearPersonalLeaderboard() {
  saveLeaderboardEntries([]);
}
