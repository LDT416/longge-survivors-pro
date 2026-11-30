// Pro 版无头极限压测：全 12 武器出伤、12 超武进化、龙小弟交互/随行、好友排行榜挑战码校验、无尽双Boss协同与多结局分支！
globalThis.window = { AudioContext: null, webkitAudioContext: null, devicePixelRatio: 1, location: { origin: "https://example.github.io", pathname: "/longge-survivors-pro/" } };
globalThis.Image = class { set src(_) {} };
globalThis.performance = { now: () => Date.now() };
const store = {};
globalThis.localStorage = {
  getItem: (k) => store[k] || null,
  setItem: (k, v) => { store[k] = String(v); },
};

import { SurvivorEngine } from "../src/engine.js";
import { PASSIVES, WEAPONS } from "../src/data.js";
import {
  addEntryToLeaderboard,
  buildChallengeShareInfo,
  createEntryFromSummary,
  getSortedLeaderboard,
  parseChallengeTokens,
} from "../src/leaderboard.js";

const mockCanvas = { width: 1280, height: 720, getContext: () => ({ setTransform() {} }) };
const events = [];
const engine = new SurvivorEngine(mockCanvas, {
  onHud: () => {},
  onToast: (t, s) => events.push({ type: "toast", t, s }),
  onLevelUp: (choices, lv) => {
    events.push({ type: "levelup", lv, count: choices.length });
    engine.applyUpgrade(choices[0]);
  },
  onChest: (rewards, hasEvo) => {
    events.push({ type: "chest", rewards, hasEvo });
    engine.paused = false;
  },
  onNpcEvent: (evt) => {
    events.push({ type: "npc", evt });
  },
  onMilestoneChoice: (sum) => {
    events.push({ type: "milestone", sum });
  },
  onGameOver: (sum) => events.push({ type: "gameover", sum }),
  onVictory: (sum) => events.push({ type: "victory", sum }),
});

function tick(sec) {
  const n = Math.ceil(sec * 60);
  for (let i = 0; i < n; i++) engine.update(1 / 60);
}

// 1. 开局使用 QQ群土皇帝皮肤 + 解锁全部 12 武器 & 12 被动压测！
engine.startNewRun("emperor");
engine.maxWeapons = 12;
engine.maxPassives = 12;
for (const wid of Object.keys(WEAPONS)) {
  engine.weapons[wid] = { lv: 5, evolved: false, cd: 0.05 };
  engine.damageByWeapon[wid] = 0;
}
for (const pid of Object.keys(PASSIVES)) {
  engine.passives[pid] = 2;
}
for (let i = 0; i < 20; i++) {
  const a = (i / 20) * Math.PI * 2;
  engine.spawnEnemy("guard", Math.cos(a) * 135, Math.sin(a) * 135, 6, i % 4 === 0);
}
engine.player.invulnTimer = 999;

tick(6.5);
const dmgHits = Object.entries(engine.damageByWeapon).filter(([, v]) => v > 0);
if (dmgHits.length < 12) {
  throw new Error(`Expected all 12 weapons to deal damage! Got ${dmgHits.length}/12: ${JSON.stringify(engine.damageByWeapon)}`);
}
console.log("[PASS] All 12 active weapons fired & dealt damage:", engine.damageByWeapon);

// 2. 测试连续开黄金宝箱完成超武进化
for (let i = 0; i < 12; i++) engine.openBossChest();
const evoCount = Object.values(engine.weapons).filter((w) => w.evolved).length;
if (evoCount < 12) throw new Error(`Expected 12 evolved weapons, got ${evoCount}`);
console.log("[PASS] All 12 Super Weapons evolved cleanly!");

// 3. 测试龙小弟 NPC 互动招募 + 随行助攻
engine.player.coins = 1000;
engine.npcs = [{ x: engine.player.x, y: engine.player.y, r: 22, bob: 0, life: 30 }];
tick(0.05);
if (!events.some((e) => e.type === "npc")) throw new Error("NPC interaction failed to trigger!");
engine.resolveNpcChoice("recruit");
if (engine.followers.length !== 1) throw new Error("Expected 1 follower recruited!");
console.log("[PASS] Xiaodi NPC event & follower recruitment passed!");

// 4. 测试 280s 终局 Boss 前对象 -> 击败 -> 触发抉择门 -> 踏入无尽清算轮回 & 双Boss联手！
engine.time = 279.9;
tick(0.3);
const b3 = engine.activeBosses.find((b) => b.id === "boss3");
if (!b3) throw new Error("Boss 3 failed to spawn at 280s!");
engine.killEnemy(b3);
if (!events.some((e) => e.type === "milestone")) throw new Error("Milestone choice gate failed to trigger!");
engine.chooseMilestoneDecision(true); // 踏入无尽轮回！
if (!engine.endlessMode || engine.endlessCycle !== 1) throw new Error("Failed to enter Endless Loop 1!");

// 推进到无尽双 Boss 降临点
engine.time = engine.nextLoopAt - 0.1;
engine.activeBosses = [];
tick(0.3);
if (engine.activeBosses.length < 2) throw new Error(`Expected Dual Bosses in Endless Loop, got ${engine.activeBosses.length}`);
console.log("[PASS] Endless Loop + Dual Bosses (Boss 4 & Boss 5) spawned simultaneously!");

// 击杀 Loop 1 双 Boss 后应再次弹出无尽抉择门，进入 Loop 2 应再叠加一条词条！
for (const b of [...engine.activeBosses]) engine.killEnemy(b);
engine.chooseMilestoneDecision(true);
if (engine.endlessCycle !== 2 || engine.endlessModifiers.length < 2) {
  throw new Error(`Expected Endless Loop 2 with >=2 modifiers, got cycle=${engine.endlessCycle}, mods=${engine.endlessModifiers}`);
}
console.log("[PASS] Endless Loop 2 escalation & stacking modifier verified:", engine.endlessModifiers);

// 5. 测试撤离胜利结局 & 好友排行榜战绩加密分享口令校验
const winSum = engine.getRunSummary(true, engine.resolveEnding(true));
const entry = createEntryFromSummary(winSum, "大主厨主人", "极速群");
addEntryToLeaderboard(entry);
const share = buildChallengeShareInfo(entry);
const parsed = parseChallengeTokens(share.copyText);
if (parsed.length !== 1 || parsed[0].score !== entry.score) {
  throw new Error("Leaderboard challenge token encode/decode mismatch!");
}
// 防篡改检验
const tampered = share.token.slice(0, -4) + "AAAA";
if (parseChallengeTokens(tampered).length !== 0) {
  throw new Error("Tampered token should be rejected!");
}
const board = getSortedLeaderboard({ sortBy: "score", includeNpc: true });
console.log(`[PASS] Leaderboard verified! Score=${entry.score}, Sorted entries=${board.length}, EndlessLoop=${entry.endlessCycle}, Ending=${winSum.ending.title}`);
process.exit(0);
