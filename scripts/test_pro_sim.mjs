// Pro 升级版无头压测：全 16 武器出伤、16 超武进化+无限突破、Sakura&波兰双子精英与骂龙气泡、漫展弹幕队、无警察无赖胜利结局与死亡倒戈结局！
globalThis.window = { AudioContext: null, webkitAudioContext: null, devicePixelRatio: 1, location: { origin: "https://ldt416.github.io", pathname: "/longge-survivors-pro/" } };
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
  onNpcEvent: (evt) => events.push({ type: "npc", evt }),
  onMilestoneChoice: (sum, cycle) => events.push({ type: "milestone", sum, cycle }),
  onGameOver: (sum) => events.push({ type: "gameover", sum }),
  onVictory: (sum) => events.push({ type: "victory", sum }),
});

function tick(sec) {
  const n = Math.ceil(sec * 60);
  for (let i = 0; i < n; i++) engine.update(1 / 60);
}

// 1. 全 16 把武器 & 16 个被动压测！
engine.startNewRun("lotus");
if (engine.maxWeapons !== 8) throw new Error(`Expected base maxWeapons=8, got ${engine.maxWeapons}`);
engine.maxWeapons = 16;
engine.maxPassives = 16;
for (const wid of Object.keys(WEAPONS)) {
  engine.weapons[wid] = { lv: 5, evolved: false, overLv: 0, cd: 0.05 };
  engine.damageByWeapon[wid] = 0;
}
for (const pid of Object.keys(PASSIVES)) {
  engine.passives[pid] = 2;
}
for (let i = 0; i < 24; i++) {
  const a = (i / 24) * Math.PI * 2;
  const k = i % 3 === 0 ? "cos_photog" : i % 3 === 1 ? "cos_coser" : "guard";
  engine.spawnEnemy(k, Math.cos(a) * 140, Math.sin(a) * 140, 8, i % 5 === 0);
}
engine.player.invulnTimer = 999;

tick(6.5);
const dmgHits = Object.entries(engine.damageByWeapon).filter(([, v]) => v > 0);
if (dmgHits.length < 16) {
  throw new Error(`Expected all 16 weapons to deal damage! Got ${dmgHits.length}/16: ${JSON.stringify(engine.damageByWeapon)}`);
}
console.log("[PASS] All 16 active weapons fired & dealt damage:", engine.damageByWeapon);

// 2. 全 16 超武进化 + 超武突破 (+1) 验证
for (let i = 0; i < 16; i++) engine.openBossChest();
const evoCount = Object.values(engine.weapons).filter((w) => w.evolved).length;
if (evoCount < 16) throw new Error(`Expected 16 evolved weapons, got ${evoCount}`);
for (const pid of Object.keys(PASSIVES)) engine.passives[pid] = 6;
const evoBreakChoices = engine.buildUpgradeChoices();
const breakOpt = evoBreakChoices.find((c) => c.kind === "evo_break");
if (!breakOpt) {
  throw new Error("Expected evo_break upgrade option once weapons are evolved!");
}
engine.applyUpgrade(breakOpt);
if ((engine.weapons[breakOpt.id].overLv || 0) < 1) {
  throw new Error("Evo breakthrough did not increment overLv!");
}
console.log("[PASS] All 16 Super Weapons evolved & Evo Breakthrough (+1) verified on:", breakOpt.id);

// 3. 验证 Sakura & 波兰双子精英共享形象、弹幕与靠近骂龙气泡
engine.spawnGroupDuoElites();
const sak = engine.enemies.find((e) => e.kind === "sakura");
const pol = engine.enemies.find((e) => e.kind === "poland");
if (!sak || !pol || sak.sprite !== pol.sprite || sak.sprite !== "enemy_group_duo") {
  throw new Error("Sakura & Poland must share sprite enemy_group_duo!");
}
sak.x = engine.player.x + 260; sak.y = engine.player.y; sak.hp = 99999; sak.shootCd = 0.05; sak.chargeCd = 99;
pol.x = engine.player.x - 260; pol.y = engine.player.y; pol.hp = 99999; pol.shootCd = 0.05; pol.chargeCd = 99;
tick(0.2);
if (engine.enemyProjs.length < 8 || engine.speechBubbles.length < 1) {
  throw new Error(`Expected Sakura/Poland bullets & roast bubbles! projs=${engine.enemyProjs.length}, bubbles=${engine.speechBubbles.length}`);
}
console.log(`[PASS] Sakura & Poland shared-sprite elites fired ${engine.enemyProjs.length} bullets & ${engine.speechBubbles.length} roast bubbles!`);

// 4. 验证龙小弟 NPC 招募（绝不强行死亡）+ 龙哥死亡才触发龙小弟倒戈结局，活着撤离触发无警察犯贱无赖结局！
engine.player.coins = 1000;
engine.triggerNpcInteraction();
engine.resolveNpcChoice("recruit");
const winEnding = engine.resolveEnding(true);
const deathEnding = engine.resolveEnding(false);
if (winEnding.id !== "win_shameless" || !winEnding.title.includes("警察没说我犯罪我就是没犯罪")) {
  throw new Error("Expected shameless non-police victory ending, got: " + winEnding.id);
}
if (deathEnding.id !== "death_betrayal") {
  throw new Error("Expected Xiaodi betrayal ending ONLY on death after recruiting, got: " + deathEnding.id);
}
console.log("[PASS] Endings verified! Win:", winEnding.id, "| Death (with Xiaodi):", deathEnding.id);

// 5. 无尽模式双 Boss & 排行榜
engine.chooseMilestoneDecision(true);
engine.time = engine.nextLoopAt - 0.1;
engine.activeBosses = [];
tick(0.3);
if (engine.activeBosses.length < 2) throw new Error("Expected Endless Dual Bosses!");
const winSum = engine.getRunSummary(true, engine.resolveEnding(true));
const entry = createEntryFromSummary(winSum, "测试主机");
addEntryToLeaderboard(entry);
const share = buildChallengeShareInfo(entry);
if (parseChallengeTokens(share.copyText).length !== 1) throw new Error("Leaderboard token failed!");
console.log(`[PASS] Endless Dual Boss + Leaderboard OK! Score=${entry.score}, Loop=${entry.endlessCycle}`);
process.exit(0);
