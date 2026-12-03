// Pro 深度升级版无头压测：
// 1. 全 18 武器 + 18 超武进化 + 超武高伤突破
// 2. 水手服龙哥(加工速) 皮肤属性验证
// 3. 伪装成龙小弟的女 Boss【景三】靠近触发突袭验证
// 4. 双形态 Boss【秦川(温柔形态) → 淮晚(纯黑超强形态)】变身 & 按地镇压结局验证
// 5. 4 大后期机制怪（反伤/吸能/404分身/禁闭官）验证
// 6. 深圳科技大学(404虚构校区) 分支 & 专属结局 & 严格无前女友分支验证
// 7. 吸血鬼幸存者级性能上限（投射物/敌弹/钞票合并/粒子封顶）压测

globalThis.window = { AudioContext: null, webkitAudioContext: null, devicePixelRatio: 1, location: { origin: "https://ldt416.github.io", pathname: "/longge-survivors-pro/" } };
globalThis.Image = class { set src(_) {} };
globalThis.performance = { now: () => Date.now() };
const store = {};
globalThis.localStorage = {
  getItem: (k) => store[k] || null,
  setItem: (k, v) => { store[k] = String(v); },
};

import { SurvivorEngine } from "../src/engine.js";
import { APP_VERSION, BOSS_DEFS, CHANGELOG, CHARACTER_SKINS, ENDINGS, ENEMY_TYPES, ITEM_COMBOS, META_UPGRADES, PASSIVES, SATIRE_CHARACTER_LORE, WEAPONS } from "../src/data.js";
import {
  addEntryToLeaderboard,
  bankRunCoins,
  buildChallengeShareInfo,
  buyMetaUpgrade,
  createEntryFromSummary,
  parseChallengeTokens,
  refundAllMeta,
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
  onMilestoneChoice: (sum, cycle, reason) => events.push({ type: "milestone", sum, cycle, reason }),
  onGameOver: (sum) => events.push({ type: "gameover", sum }),
  onVictory: (sum) => events.push({ type: "victory", sum }),
});

function tick(sec) {
  const n = Math.ceil(sec * 60);
  for (let i = 0; i < n; i++) engine.update(1 / 60);
}

// 0. 确认已彻底移除“前女友/前对象”剧情分支
const serializedData = JSON.stringify({ BOSS_DEFS, ENEMY_TYPES, SATIRE_CHARACTER_LORE, ENDINGS, CHARACTER_SKINS });
if (/前女友|前对象/.test(serializedData)) {
  throw new Error("Found leftover ex-girlfriend/前对象 text in data.js!");
}
console.log("[PASS] Zero ex-girlfriend/前对象 references remain in data.js!");

// 1. 水手服龙哥皮肤（加工速）+ 全 18 武器 & 18 被动出伤压测！
engine.startNewRun("sailor");
const sailorStats = engine.getStats();
if (sailorStats.cdMult > 0.8 || !engine.weapons.voicechanger) {
  throw new Error(`Sailor skin expected fast cdMult<=0.8 and voicechanger start weapon! Got cdMult=${sailorStats.cdMult}`);
}
console.log(`[PASS] Sailor Longge skin verified: startWeapon=voicechanger, cdMult=${sailorStats.cdMult}`);

engine.maxWeapons = 18;
engine.maxPassives = 18;
for (const wid of Object.keys(WEAPONS)) {
  engine.weapons[wid] = { lv: 5, evolved: false, overLv: 0, cd: 0.05 };
  engine.damageByWeapon[wid] = 0;
}
for (const pid of Object.keys(PASSIVES)) {
  engine.passives[pid] = 3;
}
for (let i = 0; i < 24; i++) {
  const a = (i / 24) * Math.PI * 2;
  const k = i % 4 === 0 ? "mech_reflector" : i % 4 === 1 ? "mech_vampire" : i % 4 === 2 ? "mech_splitter" : "mech_warden";
  engine.spawnEnemy(k, Math.cos(a) * 120, Math.sin(a) * 120, 350, false);
}
engine.player.invulnTimer = 999;

tick(6.0);
const dmgHits = Object.entries(engine.damageByWeapon).filter(([, v]) => v > 0);
if (dmgHits.length < 18) {
  throw new Error(`Expected all 18 weapons to deal damage! Got ${dmgHits.length}/18: ${JSON.stringify(engine.damageByWeapon)}`);
}
if (engine.projectiles.length > 75 || engine.enemyProjs.length > 85 || engine.particles.length > 55) {
  throw new Error(`Entity caps breached! proj=${engine.projectiles.length}, eProj=${engine.enemyProjs.length}, pt=${engine.particles.length}`);
}
console.log(`[PASS] All 18 weapons fired & dealt damage! Caps held: proj=${engine.projectiles.length}, eProj=${engine.enemyProjs.length}, particles=${engine.particles.length}`);

// 2. 全 18 超武进化 + 超武高伤突破验证
for (let i = 0; i < 18; i++) engine.openBossChest();
const evoCount = Object.values(engine.weapons).filter((w) => w.evolved).length;
if (evoCount < 18) throw new Error(`Expected 18 evolved weapons, got ${evoCount}`);
console.log("[PASS] All 18 Super Weapons evolved cleanly!");

// 3. 验证伪装成龙小弟的女 Boss【景三】：靠近即撕掉伪装变 Boss 攻击龙哥！
engine.startNewRun("sailor");
engine.player.invulnTimer = 999;
engine.npcs = [];
engine.activeBosses = [];
engine.enemies = [];
engine.enemyProjs = [];
engine.spawnNpcNearPlayer(150, true);
const fakeXd = engine.npcs[0];
if (!fakeXd || !fakeXd.isJingsanDisguise) throw new Error("Expected disguised Jingsan NPC!");
fakeXd.x = engine.player.x + 40;
fakeXd.y = engine.player.y;
tick(0.05);
const jingsanBoss = engine.activeBosses.find((b) => b.id === "boss_jingsan");
if (!jingsanBoss || engine.enemyProjs.length < 5) {
  throw new Error(`Expected Jingsan boss ambush reveal & attack! boss=${!!jingsanBoss}, projs=${engine.enemyProjs.length}`);
}
console.log(`[PASS] Female Boss Jingsan (disguised as Xiaodi) revealed & attacked immediately! HP=${jingsanBoss.hp}`);

// 4. 验证双形态 Boss【秦川(温柔形态) → 淮晚(纯黑超强形态)】
const qDef = BOSS_DEFS.find((b) => b.id === "boss_qinchuan");
const qc = engine.spawnBoss(qDef, 1.0, engine.player.x + 260, engine.player.y);
if (!qc || qc.phase !== 1 || !qDef.quote.includes("龙哥，我不会伤害你的")) {
  throw new Error("Expected Qinchuan Phase 1 gentle form!");
}
const p1Hp = qc.maxHp;
const p1Dmg = qc.dmg;
qc.hp = Math.floor(qc.maxHp * 0.5);
tick(0.1);
if (!qc.isHuaiwan || qc.phase !== 2 || qc.maxHp <= p1Hp || qc.dmg <= p1Dmg) {
  throw new Error(`Expected Huaiwan Phase 2 dark transformation! phase=${qc.phase}, isHuaiwan=${qc.isHuaiwan}`);
}
const huaiwanDeath = engine.resolveEnding(false);
if (huaiwanDeath.id !== "death_huaiwan") {
  throw new Error(`Expected death_huaiwan ending when defeated by Huaiwan, got ${huaiwanDeath.id}`);
}
console.log(`[PASS] Qinchuan -> Huaiwan dark ultra-boss verified! Phase2 HP=${qc.maxHp}, DMG=${qc.dmg}, Ending=${huaiwanDeath.id}`);

// 5. 验证 4 大机制怪核心行为（反伤盾反射、404校友分裂、禁闭环）
engine.enemyProjs = [];
const ref = engine.spawnEnemy("mech_reflector", engine.player.x + 150, engine.player.y, 1, false);
ref.reflectActive = true;
ref.reflectShootCd = 0;
engine.hitEnemy(ref, 100, "blade", 0, false, false);
if (!engine.enemyProjs.some((p) => p.kind === "mirror")) {
  throw new Error("Reflector mechanic enemy did not reflect mirror projectile!");
}
const spl = engine.spawnEnemy("mech_splitter", engine.player.x + 160, engine.player.y, 1, false);
const countBeforeSplit = engine.enemies.length;
engine.killEnemy(spl);
const clones = engine.enemies.filter((e) => e.isClone && !e.dead);
if (clones.length < 2 || engine.enemies.length < countBeforeSplit + 2) {
  throw new Error(`Splitter mechanic enemy did not split into 2 clones! clones=${clones.length}`);
}
console.log("[PASS] Mechanic enemies verified (Reflector mirror shot + SZUST Splitter 2x clones)!");

// 6. 验证后期新分支【深圳科技大学（404虚构校区）】与专属结局
engine.activeBosses = [];
engine.chooseMilestoneDecision("szust");
if (!engine.szustBranch || engine.getCurrentStage().id !== "szust") {
  throw new Error("Failed to enter SZUST branch!");
}
engine.szustTimer = 25;
tick(0.1);
const dean = engine.activeBosses.find((b) => b.id === "boss_szust");
if (!dean) throw new Error("Expected SZUST 404 Dean boss to spawn in SZUST branch!");
engine.killEnemy(dean);
const szustEnding = engine.resolveEnding(true);
if (szustEnding.id !== "win_szust") {
  throw new Error(`Expected win_szust ending after clearing SZUST branch, got ${szustEnding.id}`);
}
console.log(`[PASS] SZUST 404 Branch + Dean Boss + Exclusive Ending (${szustEnding.id}) verified!`);

// 7. 验证新 Boss【虹夏】：一技能 3 秒红虚线蓄力穿血直线(附带3秒减速+流血) & 二技能长方形预警 20% 最大血量远距斩击！
engine.startNewRun("default");
engine.enemies = [];
engine.activeBosses = [];
engine.player.invulnTimer = 0;
engine.player.hp = engine.player.maxHp;
const hxDef = BOSS_DEFS.find((b) => b.id === "boss_hongxia");
if (!hxDef) throw new Error("Missing boss_hongxia definition!");
const hx = engine.spawnBoss(hxDef, 1.0, engine.player.x + 220, engine.player.y);
hx.hongxiaSkillCd = 0.05;
hx.hongxiaSkillIdx = 0;
// 触发一技能：蓄力 3 秒
tick(0.1);
if (engine.hongxiaLasers.length !== 1 || engine.hongxiaLasers[0].maxCharge !== 3.0) {
  throw new Error(`Expected Hongxia Skill 1 with 3.0s charge! got ${JSON.stringify(engine.hongxiaLasers)}`);
}
// 让蓄力走完 3 秒并射出命中龙哥
engine.hongxiaLasers[0].charge = 0.05;
engine.hongxiaLasers[0].ang = Math.atan2(engine.player.y - 18 - engine.hongxiaLasers[0].y, engine.player.x - engine.hongxiaLasers[0].x);
const spdBeforeBleed = engine.getStats().moveSpeed;
tick(0.1);
if (engine.player.bleedTimer < 2.5 || engine.player.bleedSlowTimer < 2.5) {
  throw new Error(`Expected 3s bleed + slow after Hongxia Skill 1 hit! bleed=${engine.player.bleedTimer}, slow=${engine.player.bleedSlowTimer}`);
}
if (engine.getStats().moveSpeed >= spdBeforeBleed) {
  throw new Error("Expected moveSpeed slow during Hongxia bleedSlowTimer!");
}
const hpAfterLaser = engine.player.hp;
tick(0.6); // 流血跳伤生效
if (engine.player.hp >= hpAfterLaser) {
  throw new Error("Expected bleed DoT tick to deal damage!");
}
console.log(`[PASS] Boss Hongxia Skill 1 (3s red dashed charge -> blood line -> 3s slow+bleed) verified!`);

// 触发二技能：长方形预警远距斩击（血量上限 20% 伤害）
engine.hongxiaLasers = [];
engine.player.bleedTimer = 0;
engine.player.bleedSlowTimer = 0;
engine.player.hp = engine.player.maxHp;
engine.player.invulnTimer = 0;
hx.hongxiaSkillCd = 0.05;
hx.hongxiaSkillIdx = 1;
tick(0.1);
if (engine.hongxiaSlashes.length !== 1) throw new Error("Expected Hongxia Skill 2 rectangle slash!");
engine.hongxiaSlashes[0].warn = 0.02;
const expected20Pct = Math.round(engine.player.maxHp * 0.2);
const hpBeforeSlash = engine.player.hp;
tick(0.08);
const actualLoss = hpBeforeSlash - engine.player.hp;
if (Math.abs(actualLoss - expected20Pct) > 2) {
  throw new Error(`Expected Hongxia Skill 2 to deal 20% maxHp (${expected20Pct}), got loss=${actualLoss}`);
}
console.log(`[PASS] Boss Hongxia Skill 2 (rectangle warning -> 20% maxHp=${expected20Pct} slash) verified!`);

// 8. 验证随机运营事件（学业被戳破 & 发表暴言挂人：正负向随机结果均可正常触发！）
engine.startNewRun("default");
const baseDmgBoost = engine._extraDmgBoost || 0;
engine.triggerRandomEvent("academic_expose");
engine.resolveNpcChoice("re_academic_expose__gamble_bluff", 0.1); // 强制正向
if ((engine._extraDmgBoost || 0) <= baseDmgBoost) throw new Error("Expected positive academic_expose buff!");
engine.triggerRandomEvent("rant_post");
engine.resolveNpcChoice("re_rant_post__gamble_rant", 0.9); // 强制负向
if (!engine.statusEffects.some((ef) => ef.id === "rant_backfire" && !ef.positive)) {
  throw new Error("Expected negative rant_post backfire debuff!");
}
console.log("[PASS] Random Operating Events (positive + negative random outcomes) verified!");

// 9. 验证局外永久成长【黑心天赋商店】（存钱、购买、全额洗点、满级假死复活 + 后期 8:00 怪物可击杀血量平衡！）
const banked = bankRunCoins({ coins: 600, kills: 400, time: 480, victory: true });
if (banked.earned < 500) throw new Error("Expected meta coin banking to earn >=500!");
const dmgDef = META_UPGRADES.find((u) => u.id === "meta_dmg");
const revDef = META_UPGRADES.find((u) => u.id === "meta_revive");
const buy1 = buyMetaUpgrade(dmgDef);
if (!buy1.ok || buy1.newLv !== 1) throw new Error("Failed to buy meta_dmg!");
// 给足积蓄买满 meta_revive 测试假死复活！
bankRunCoins({ coins: 4000, kills: 0, time: 0, victory: false });
buyMetaUpgrade(revDef);
buyMetaUpgrade(revDef);
buyMetaUpgrade(revDef);
engine.startNewRun("default");
if (engine.revivesLeft !== 1) throw new Error(`Expected 1 meta revive, got ${engine.revivesLeft}`);
engine.player.hp = 10;
engine.damagePlayer(999);
if (engine.player.dead || engine.player.hp < engine.player.maxHp * 0.9 || engine.revivesLeft !== 0) {
  throw new Error("Meta revive failed to save player at full HP!");
}
// 核查 8:00 (480s) 后期普通怪与红眼精英血量 + 真实 6 槽零局外天赋玩家 10 秒割草清场实测！
engine.time = 480;
const lateMech = engine.spawnEnemy("mech_warden", 300, 0, 1, false);
const lateElite = engine.spawnEnemy("mech_warden", 320, 0, 1, true);
if (lateMech.maxHp > 400 || lateElite.maxHp > 700) {
  throw new Error(`Late-game mob still too tanky at 8:00! normal=${lateMech.maxHp}, elite=${lateElite.maxHp}`);
}
refundAllMeta();
// 模拟真实普通玩家：0 局外天赋、Lv.24、默认 6 武器槽（仅 2 件超武 + 4 件 Lv.5 武器），在 t=480s 被 24 只后期混编怪（含机制怪/重盾/抽象梗/精英）包围，10 秒内必须畅快击杀 >=16 只！
engine.startNewRun("default");
engine.time = 480;
engine.player.level = 24;
engine.player.invulnTimer = 999;
engine.enemies = [];
engine.weapons = {
  blade: { lv: 5, evolved: true, overLv: 0, cd: 0.05 },
  paper: { lv: 5, evolved: true, overLv: 0, cd: 0.05 },
  phone: { lv: 5, evolved: false, overLv: 0, cd: 0.05 },
  pie: { lv: 5, evolved: false, overLv: 0, cd: 0.05 },
  check: { lv: 5, evolved: false, overLv: 0, cd: 0.05 },
  megaphone: { lv: 5, evolved: false, overLv: 0, cd: 0.05 },
};
engine.passives = { skin: 2, mouth: 2, heart: 2, keyboard: 1 };
const lateKinds = ["mech_warden", "mech_reflector", "mech_vampire", "mech_splitter", "guard", "meme_naiwa", "meme_mjspider", "cos_coser"];
for (let i = 0; i < 24; i++) {
  const a = (i / 24) * Math.PI * 2;
  engine.spawnEnemy(lateKinds[i % lateKinds.length], engine.player.x + Math.cos(a) * 140, engine.player.y + Math.sin(a) * 140, 1, i % 5 === 0);
}
const killsBefore = engine.player.kills;
tick(10.0);
const lateKills = engine.player.kills - killsBefore;
if (lateKills < 16) {
  throw new Error(`Real 6-slot player failed to mow down 8:00 mobs smoothly! Only killed ${lateKills}/24 in 10s`);
}
console.log(`[PASS] Meta PowerUp Shop + Full Revive + 8:00 Balanced Mob HP (warden=${lateMech.maxHp}, elite=${lateElite.maxHp}) + 6-slot mow test (${lateKills} kills in 10s) verified!`);

// 10. 验证全新 4 大街机道具（龙哥二手电瓶车、超载充电宝、时停遥控器、假红包诱饵）+ 更新公告数据！
if (!APP_VERSION || !Array.isArray(CHANGELOG) || CHANGELOG[0].version !== APP_VERSION) {
  throw new Error("APP_VERSION must match top CHANGELOG entry!");
}
engine.startNewRun("default");
engine.enemies = [];
engine.pickups = [];
const baseMove = engine.getStats().moveSpeed;
const baseCd = engine.getStats().cdMult;
engine.pickups.push({ x: engine.player.x, y: engine.player.y, kind: "ebike", bob: 0 });
engine.pickups.push({ x: engine.player.x, y: engine.player.y, kind: "superbattery", bob: 0 });
engine.pickups.push({ x: engine.player.x, y: engine.player.y, kind: "timestop", bob: 0 });
engine.pickups.push({ x: engine.player.x, y: engine.player.y, kind: "fakepacket", bob: 0 });
const dummy = engine.spawnEnemy("colleague_m", engine.player.x + 28, engine.player.y, 1, false);
tick(0.25);
if (engine.ebikeTimer <= 0 || engine.getStats().moveSpeed <= baseMove * 1.5) {
  throw new Error(`E-bike buff failed! timer=${engine.ebikeTimer}, spd=${engine.getStats().moveSpeed}`);
}
if (engine.superBatteryTimer <= 0 || engine.getStats().cdMult >= baseCd * 0.7) {
  throw new Error(`Super battery buff failed! timer=${engine.superBatteryTimer}`);
}
if (engine.timeStopTimer <= 0 || engine.lureBombs.length < 1) {
  throw new Error(`Timestop or fakepacket lure failed! ts=${engine.timeStopTimer}, lures=${engine.lureBombs.length}`);
}
if (dummy.hp >= dummy.maxHp) {
  throw new Error("E-bike ramming failed to damage nearby enemy!");
}
console.log(`[PASS] Street Items (E-bike ram + SuperBattery + TimeStop + FakePacket Lure) & Changelog ${APP_VERSION} verified!`);

// 11. 验证 v2.5.0 6 大街机道具融合组合技 + 双道具融合箱 + 抽象梗三巨头（奶蛙/MJ蜘蛛侠/紫薯精灭霸）！
if (!Array.isArray(ITEM_COMBOS) || ITEM_COMBOS.length !== 6) {
  throw new Error(`Expected 6 ITEM_COMBOS, got ${ITEM_COMBOS?.length}`);
}
engine.startNewRun("default");
engine.enemies = [];
engine.pickups = [];
engine.player.invulnTimer = 999;
// 11a. 双道具融合箱：拾取后爆出 2 件不同的街机道具
engine.pickups.push({ x: engine.player.x, y: engine.player.y, kind: "combo_box", bob: 0 });
tick(0.05);
const droppedStreet = engine.pickups.filter((pk) => ["ebike", "superbattery", "timestop", "fakepacket"].includes(pk.kind));
if (droppedStreet.length < 2 || droppedStreet[0].kind === droppedStreet[1].kind) {
  throw new Error(`combo_box must spawn 2 distinct street items! got ${JSON.stringify(droppedStreet.map((x) => x.kind))}`);
}
// 11b. 道具组合 1：电瓶车 + 超载充电宝 -> 超频雷霆鬼火电驴 (thunder_ebike)
engine.pickups = [];
engine.pickups.push({ x: engine.player.x, y: engine.player.y, kind: "ebike", bob: 0 });
tick(0.05);
engine.pickups.push({ x: engine.player.x, y: engine.player.y, kind: "superbattery", bob: 0 });
tick(0.05);
if (engine.activeCombo?.id !== "thunder_ebike") {
  throw new Error(`Expected thunder_ebike combo, got ${engine.activeCombo?.id}`);
}
// 11c. 道具组合 2：超载充电宝 + 时停遥控器 -> 量子时停零冷却超频 (quantum_stop, 100% 暴击)
engine.activeCombo = null;
engine.ebikeTimer = 0;
engine.superBatteryTimer = 8;
engine.pickups.push({ x: engine.player.x, y: engine.player.y, kind: "timestop", bob: 0 });
tick(0.05);
if (engine.activeCombo?.id !== "quantum_stop" || engine.getStats().critChance < 0.99) {
  throw new Error(`Expected quantum_stop combo with 100% crit, got id=${engine.activeCombo?.id}, crit=${engine.getStats().critChance}`);
}
// 11d. 抽象梗三巨头验证：奶蛙、MJ胖子蜘蛛侠（78元盒饭3连扇形弹）、紫薯精灭霸（打响指消灭一半普通小怪 + 6宝石弹）
engine.startNewRun("default");
engine.enemies = [];
engine.enemyProjs = [];
engine.player.invulnTimer = 999;
const nw = engine.spawnEnemy("meme_naiwa", engine.player.x + 150, engine.player.y, 1, false);
const mj = engine.spawnEnemy("meme_mjspider", engine.player.x + 210, engine.player.y, 1, false);
if (!nw || !mj) throw new Error("Failed to spawn meme_naiwa or meme_mjspider!");
mj.shootCd = 0.02;
tick(0.1);
const mjShots = engine.enemyProjs.filter((p) => p.kind === "flash").length;
if (mjShots < 3) {
  throw new Error(`Expected meme_mjspider to fire 3 lunchbox fan projectiles! got ${mjShots}`);
}
engine.enemyProjs = [];
for (let i = 0; i < 16; i++) {
  engine.spawnEnemy("colleague_m", engine.player.x + 220 + (i % 4) * 14, engine.player.y + Math.floor(i / 4) * 14 - 24, 1, false);
}
const th = engine.spawnEnemy("meme_thanos", engine.player.x + 250, engine.player.y, 1, true);
if (!th) throw new Error("Failed to spawn meme_thanos!");
const mobsBeforeSnap = engine.enemies.filter((e) => !e.dead && !e.isElite && !e.isBoss).length;
th.thanosSnapCd = 0.02;
tick(0.1);
if (th.thanosSnapPrep <= 0) throw new Error("Expected meme_thanos to start thanosSnapPrep charge!");
th.thanosSnapPrep = 0.02;
tick(0.1);
const mobsAfterSnap = engine.enemies.filter((e) => !e.dead && !e.isElite && !e.isBoss).length;
const gemShots = engine.enemyProjs.filter((p) => p.kind === "star" && p.eliteBullet).length;
if (gemShots < 6 || mobsAfterSnap >= mobsBeforeSnap) {
  throw new Error(`Thanos snap failed! gemShots=${gemShots}, mobsBefore=${mobsBeforeSnap}, mobsAfter=${mobsAfterSnap}`);
}
console.log(`[PASS] v2.5.0 Item Combos (6 pairs + combo_box) & Abstract Memes (Naiwa / MJ Spider-Man / Thanos Snap ${mobsBeforeSnap}->${mobsAfterSnap}) verified!`);

// 12. 验证无尽宿命与排行榜分享
engine.chooseMilestoneDecision("endless");
const winSum = engine.getRunSummary(true, engine.resolveEnding(true));
const entry = createEntryFromSummary(winSum, "测试主机");
addEntryToLeaderboard(entry);
const share = buildChallengeShareInfo(entry);
if (parseChallengeTokens(share.copyText).length !== 1) throw new Error("Leaderboard token failed!");
console.log(`[PASS] Endless & Leaderboard OK! Score=${entry.score}`);
process.exit(0);
