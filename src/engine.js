// 《卖报纸的小饿龙：无尽清算猎人 Pro》60Hz 吸血鬼幸存者级性能优化无尽引擎
// 18 武器(溢出弹数转高伤) / 极细防晃眼特效 / 伪装女Boss景三 / 双形态秦川→纯黑淮晚 / 4大机制怪 / 深圳科技大学分支

import { assets } from "./assets.js";
import { sound } from "./audio.js";
import { getMetaState } from "./leaderboard.js";
import { drawLonggeSurvivor } from "./rig.js";
import { renderGroundWeaponEffects, renderWeaponEffects, updateAllWeapons } from "./weapons.js";
import {
  BASE_STAGE_DURATION,
  BOSS_DEFS,
  CHARACTER_SKINS,
  ENDINGS,
  ENDLESS_MODIFIERS,
  ENEMY_ROAST_LINES,
  ENEMY_TYPES,
  EVO_MIN_WEAPON_LV,
  ITEM_COMBOS,
  LONGGE_SHAMELESS_QUOTES,
  MAX_PASSIVE_LV,
  MAX_WEAPON_LV,
  PASSIVES,
  PHASE_BANNERS,
  RANDOM_EVENTS,
  RELIC_TYPES,
  STAGES,
  WEAPONS,
} from "./data.js";

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function distSq(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

// 原地压缩数组，消除每帧 60Hz 的 .filter() 垃圾回收抖动！
function compactInPlace(arr, keepFn) {
  let w = 0;
  for (let i = 0; i < arr.length; i++) {
    if (keepFn(arr[i])) arr[w++] = arr[i];
  }
  arr.length = w;
}

export class SurvivorEngine {
  constructor(canvas, callbacks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.cb = callbacks;

    this.running = false;
    this.paused = false;
    this.viewW = 1280;
    this.viewH = 720;
    this.keys = {};
    this.joyVec = { x: 0, y: 0, active: false };
    this.vfxOpacity = 0.46; // 默认即极细清透防晃眼；可一键切换 0.22 超极简视野！
    this._enemyGrid = new Map();
    this._st = null;

    this.resetState("default");
  }

  toggleClearVfx() {
    this.vfxOpacity = this.vfxOpacity > 0.34 ? 0.22 : 0.46;
    return this.vfxOpacity <= 0.34;
  }

  resetState(skinId = "default") {
    this.skinDef = CHARACTER_SKINS.find((s) => s.id === skinId) || CHARACTER_SKINS[0];
    this.time = 0;
    this.shake = 0;
    this.flashAlpha = 0;
    this.spawnTimer = 0;
    this.propSpawnTimer = 4.0;
    this.npcSpawnTimer = 22.0;
    this.relicSpawnTimer = 38.0;
    this.streetItemTimer = 20.0;
    this.thanosSpawnTimer = 115.0;
    this.randomEventTimer = 46.0;
    this.duoSpawnTimer = 95.0; // 95s 首次迎来群友双子精英 Sakura & 波兰！
    this.ringEventTriggered = false;
    this.nextBannerIdx = 0;
    this.spawnedBossIds = new Set();
    this.activeBosses = [];

    this.szustBranch = false;
    this.szustCompleted = false;
    this.szustTimer = 0;
    this.szustBossSpawned = false;
    this.szustHuaiwanJoined = false;
    this.jingsanAmbushedCount = 0;
    this.huaiwanCurseTimer = 48.0;
    this.spotlightBuffTimer = 0;
    this.ebikeTimer = 0;
    this.ebikeRamCd = 0;
    this.superBatteryTimer = 0;
    this.timeStopTimer = 0;
    this.lastStreetItem = null; // { kind, at } 6.5秒道具融合窗口！
    this.activeCombo = null;    // { id, name, color, timer, maxTimer, tickCd }
    this.thanosSnapRings = [];  // 灭霸响指预警/爆发特效！
    this._enemyHpCurseMult = 1.0;
    this._permCdMult = 1.0;
    this._permSpdMult = 1.0;
    this.playerSlowFactor = 1.0;
    this.statusEffects = [];
    this.pendingRandomEvent = null;
    this.lastRandomEventId = "";

    this.endlessMode = false;
    this.endlessCycle = 0;
    this.endlessDualSpawnedForCycle = false;
    this.nextLoopAt = BASE_STAGE_DURATION;
    this.endlessModifiers = [];
    this.judgementTimer = 6.5;
    this.endlessSwarmTimer = 38.0;
    this.npcCountMet = 0;
    this.recruitedEver = false;
    this.maxWeapons = 8;  // 武器槽位上限大提升至 8 槽（黑市可扩至 10 槽！）
    this.maxPassives = 8;
    this._extraDmgBoost = 0;
    this._lastRoastAt = -10;
    this._lastPlayerQuoteAt = -10;

    this.meta = (getMetaState()?.upgrades) || {};
    const revLv = this.meta.meta_revive || 0;
    this.revivesLeft = revLv >= 3 ? 1 : 0;

    const baseHp = Math.round(130 * (this.skinDef.mods.hpMult || 1) * (1 + (this.meta.meta_hp || 0) * 0.12));
    this.player = {
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      r: 17,
      skin: this.skinDef.id,
      facing: 1,
      moving: false,
      animTime: 0,
      hp: baseHp,
      maxHp: baseHp,
      regen: 0.42 + (this.meta.meta_hp || 0) * 0.25,
      shield: revLv * 16,
      shieldTimer: 0,
      level: 1,
      xp: 0,
      xpNeed: 30,
      kills: 0,
      coins: 70,
      mood: "normal",
      moodTimer: 0,
      hitFlash: 0,
      invulnTimer: 0,
      bleedTimer: 0,
      bleedSlowTimer: 0,
      bleedTick: 0,
      ebikeTimer: 0,
      comboId: "",
      dashTimer: 0,
      dashCd: 0,
      dashMaxCd: 2.8 * (this.skinDef.mods.dashCdMult || 1),
      dashDirX: 1,
      dashDirY: 0,
      dead: false,
    };

    const startW = this.skinDef.startWeapon || "blade";
    this.weapons = { [startW]: { lv: 1, evolved: false, overLv: 0, cd: 0.35 } };
    this.passives = {};
    this.damageByWeapon = { [startW]: 0 };

    // 实体与特效池
    this.enemies = [];
    this.projectiles = [];
    this.enemyProjs = [];
    this.slashes = [];
    this.zones = [];
    this.lightnings = [];
    this.bossBeams = [];
    this.hongxiaLasers = [];
    this.hongxiaSlashes = [];
    this.orbits = [];
    this.domainWaves = [];
    this.blockWalls = [];
    this.thrownBombs = [];
    this.backstabFlashes = [];
    this.diplomaStrikes = [];
    this.flashRings = [];
    this.laserBeams = [];
    this.voiceRing = null;
    this.wardenZones = [];
    this.vampireTethers = [];
    this.lureBombs = [];
    this.summons = [];
    this.followers = [];
    this.npcs = [];
    this.relics = [];
    this.gems = [];
    this.pickups = [];
    this.props = [];
    this.obstacles = [];
    this.particles = [];
    this.floatTexts = [];
    this.speechBubbles = []; // 群友 Sakura/波兰 & 景三/秦川/淮晚 & 漫展小伙伴骂龙 + 龙哥犯贱嘴炮气泡！
    this.afterimages = [];
    this._st = this.getStats();
  }

  startNewRun(skinId = "default") {
    this.resetState(skinId);
    this.running = true;
    this.paused = false;

    for (let i = 0; i < 3; i++) this.spawnPropNearPlayer(290 + i * 130);
    for (let i = 0; i < 6; i++) this.spawnObstacleNearPlayer(260 + Math.random() * 520);
    this.spawnNpcNearPlayer(340, false); // 开局首个必为真龙小弟，方便建立信任，下一个就有景三伪装！
    for (let i = 0; i < 7; i++) this.spawnEnemy(i % 2 === 0 ? "colleague_m" : "colleague_f");

    sound.startBgm("normal");
    this.emitHud();
  }

  resize(w, h) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const minSide = Math.min(w, h);
    const zoom = minSide < 460 ? 0.66 : minSide < 700 ? 0.84 : 1.0;
    this.viewW = Math.round(w / zoom);
    this.viewH = Math.round(h / zoom);
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr * zoom, 0, 0, dpr * zoom, 0, 0);
  }

  setKey(code, isDown) { this.keys[code] = isDown; }
  setJoystick(x, y, active) { this.joyVec.x = x; this.joyVec.y = y; this.joyVec.active = active; }
  clearInput() { this.keys = {}; this.joyVec = { x: 0, y: 0, active: false }; }

  triggerDash() {
    if (!this.running || this.paused || this.player.dead) return;
    const p = this.player;
    const st = this.getStats();
    if (p.dashCd > 0 || p.dashTimer > 0) return;
    let dx = 0, dy = 0;
    if (this.joyVec.active && Math.hypot(this.joyVec.x, this.joyVec.y) > 0.1) {
      dx = this.joyVec.x; dy = this.joyVec.y;
    } else {
      if (this.keys["KeyA"] || this.keys["ArrowLeft"]) dx -= 1;
      if (this.keys["KeyD"] || this.keys["ArrowRight"]) dx += 1;
      if (this.keys["KeyW"] || this.keys["ArrowUp"]) dy -= 1;
      if (this.keys["KeyS"] || this.keys["ArrowDown"]) dy += 1;
    }
    const len = Math.hypot(dx, dy);
    p.dashDirX = len > 0.01 ? dx / len : p.facing;
    p.dashDirY = len > 0.01 ? dy / len : 0;
    p.dashTimer = 0.28;
    p.invulnTimer = Math.max(p.invulnTimer, st.invulnBonus + 0.36);
    p.dashCd = st.dashMaxCd;
    sound.playDash();
    this.spawnParticles(p.x, p.y - 20, "#f5ecd7", 10, 210);
    this.addFloatText(p.x, p.y - 54, "滑步突围!", "#ffe082");
  }

  // ==================== 18 被动 + 8 局外天赋 + 等级自然成长汇总 ====================
  getStats() {
    const ps = this.passives;
    const sm = this.skinDef.mods;
    const mt = this.meta || {};
    const lvBonus = Math.max(0, (this.player?.level || 1) - 1);
    const spotOn = (this.spotlightBuffTimer || 0) > 0;
    let evDmg = 0, evCdMult = 1, evSpdMult = 1, evTakenMult = 1, evGreedMult = 1, evCrit = 0;
    for (let i = 0; i < this.statusEffects.length; i++) {
      const ef = this.statusEffects[i];
      if (ef.dmgMod) evDmg += ef.dmgMod;
      if (ef.cdMod) evCdMult *= ef.cdMod;
      if (ef.spdMod) evSpdMult *= ef.spdMod;
      if (ef.takenMod) evTakenMult *= ef.takenMod;
      if (ef.greedMod) evGreedMult *= ef.greedMod;
      if (ef.critMod) evCrit += ef.critMod;
    }
    const bleedSlow = (this.player?.bleedSlowTimer || 0) > 0 ? 0.62 : 1.0;
    const ridingEbike = (this.ebikeTimer || 0) > 0;
    const batteryOn = (this.superBatteryTimer || 0) > 0;
    const cid = this.activeCombo?.id || "";
    const quantumOn = cid === "quantum_stop";
    const thunderBike = cid === "thunder_ebike";
    return {
      maxHp: Math.round(130 * (sm.hpMult || 1) * (1 + (mt.meta_hp || 0) * 0.12 + (ps.skin || 0) * 0.22 + (ps.powerbank || 0) * 0.12) + lvBonus * 3),
      regen: 0.42 + (mt.meta_hp || 0) * 0.25 + (ps.skin || 0) * 0.75,
      cdMult: Math.max(0.14, (sm.cdMult || 1) * (this._permCdMult || 1) * (1 - (mt.meta_cd || 0) * 0.04) * (1 - (ps.mouth || 0) * 0.1 - (ps.powerbank || 0) * 0.08 - (ps.voicechip || 0) * 0.11) * (spotOn ? 0.78 : 1) * (batteryOn ? 0.55 : 1) * (quantumOn ? 0.52 : 1) * evCdMult),
      bonusProj: ps.keyboard || 0,
      areaMult: (sm.areaMult || 1) * (1 + (ps.oven || 0) * 0.15),
      dmgMult: Math.max(0.5, (sm.dmgMult || 1) * (1 + lvBonus * 0.025 + (mt.meta_dmg || 0) * 0.08 + (ps.heart || 0) * 0.18 + (ps.badge || 0) * 0.1 + (ps.hypocrisy || 0) * 0.14 + (ps.brochure || 0) * 0.2 + (this._extraDmgBoost || 0) + evDmg)),
      antiToughMult: 1 + (mt.meta_crit || 0) * 0.07 + (ps.brochure || 0) * 0.14,
      moveSpeed: Math.max(85, 200 * (sm.spdMult || 1) * (this._permSpdMult || 1) * (1 + (mt.meta_spd || 0) * 0.04 + (ps.shoes || 0) * 0.1 + (ps.itabag || 0) * 0.06 + (ps.voicechip || 0) * 0.05) * (ridingEbike ? (thunderBike ? 1.85 : 1.65) : (this.playerSlowFactor || 1) * bleedSlow) * evSpdMult),
      magnetR: 98 * (1 + (mt.meta_spd || 0) * 0.12 + (ps.shoes || 0) * 0.28) * (ridingEbike ? 1.35 : 1),
      ccMult: 1 + (ps.badge || 0) * 0.25,
      dmgReduce: Math.min(0.75, (ps.sunglass || 0) * 0.08 + (ridingEbike ? 0.5 : 0)),
      takenMult: evTakenMult,
      bulletDmgReduce: Math.min(0.48, (ps.hypocrisy || 0) * 0.1),
      invulnBonus: (ps.sunglass || 0) * 0.05,
      greedMult: (sm.greedMult || 1) * (1 + (mt.meta_greed || 0) * 0.14 + (ps.glove || 0) * 0.25 + (ps.itabag || 0) * 0.16) * (spotOn ? 1.5 : 1) * evGreedMult,
      critChance: quantumOn ? 1.0 : Math.min(0.95, 0.14 + (sm.critBonus || 0) + (mt.meta_crit || 0) * 0.03 + (ps.glove || 0) * 0.05 + (ps.filter || 0) * 0.06 + (spotOn ? 0.2 : 0) + evCrit),
      critMult: 1.65 + (ps.cloak || 0) * 0.24,
      projSpdMult: (sm.projSpdMult || 1) * (1 + (ps.filter || 0) * 0.18) * (batteryOn ? 1.25 : 1),
      dashMaxCd: Math.max(1.15, 2.8 * (sm.dashCdMult || 1) * Math.pow(0.88, ps.mask || 0)),
      xpMult: (sm.xpMult || 1) * (1 + (mt.meta_xp || 0) * 0.1 + (ps.handbook || 0) * 0.16 + (ps.itabag || 0) * 0.16),
      minionDmgMult: 1 + (ps.handbook || 0) * 0.26,
    };
  }

  getCurrentStage() {
    if (this.szustBranch) return STAGES[4];
    if (this.endlessMode) {
      const idx = (3 + this.endlessCycle) % STAGES.length;
      return STAGES[idx];
    }
    if (this.time < 130) return STAGES[0];
    if (this.time < 260) return STAGES[1];
    if (this.time < 390) return STAGES[2];
    return STAGES[3];
  }

  // ==================== 升级三选一（支持 16 武器 Lv.8 + 超武无限突破！） ====================
  buildUpgradeChoices() {
    const pool = [];
    const weaponCount = Object.keys(this.weapons).length;
    const passiveCount = Object.keys(this.passives).length;

    for (const w of Object.values(WEAPONS)) {
      const owned = this.weapons[w.id];
      const hasPair = (this.passives[w.pairPassive] || 0) >= 1;
      if (owned) {
        if (owned.evolved) {
          // 进化超武后开放【无限超武突破】，直面后期超强怪物与无尽双Boss！
          pool.push({
            kind: "evo_break",
            id: w.id,
            iconKey: w.evoIconKey,
            name: `${w.evoName} +${(owned.overLv || 0) + 1}`,
            tag: `★ 超武高伤突破`,
            desc: `该超武单发伤害永久 +30%（拒绝堆特效卡顿，专注极高爆发击破机制怪与淮晚！）`,
            pairHint: `当前突破：+${owned.overLv || 0} → +${(owned.overLv || 0) + 1}`,
            weight: 3.4,
          });
        } else if (owned.lv < MAX_WEAPON_LV) {
          pool.push({
            kind: "weapon",
            id: w.id,
            iconKey: w.iconKey,
            name: w.name,
            tag: `Lv.${owned.lv} → Lv.${owned.lv + 1}`,
            desc: w.desc[owned.lv] || w.desc[w.desc.length - 1],
            pairHint: PASSIVES[w.pairPassive]
              ? owned.lv + 1 >= EVO_MIN_WEAPON_LV
                ? `★ 已达进化等级！搭【${PASSIVES[w.pairPassive].name}】开宝箱进化！`
                : `超武搭档：${PASSIVES[w.pairPassive].name}`
              : "",
            weight: hasPair ? 4.3 : 3.2,
          });
        }
      } else if (weaponCount < this.maxWeapons) {
        pool.push({
          kind: "weapon",
          id: w.id,
          iconKey: w.iconKey,
          name: w.name,
          tag: "NEW 主动武器",
          desc: w.desc[0],
          pairHint: `Lv.5进化：${w.evoName}`,
          weight: hasPair ? 3.6 : 2.2,
        });
      }
    }

    for (const ps of Object.values(PASSIVES)) {
      const lv = this.passives[ps.id] || 0;
      if (lv < MAX_PASSIVE_LV && (lv > 0 || passiveCount < this.maxPassives)) {
        const hasPair = !!this.weapons[ps.evoWeapon];
        pool.push({
          kind: "passive",
          id: ps.id,
          iconKey: ps.iconKey,
          name: ps.name,
          tag: lv > 0 ? `Lv.${lv} → Lv.${lv + 1}` : "NEW 被动神器",
          desc: ps.desc,
          pairHint: hasPair ? `★ 已持对应武器！武器 Lv.5+ 可开宝箱进化超武！` : "",
          weight: hasPair ? 3.9 : 1.6,
        });
      }
    }

    if (pool.length === 0) {
      return [
        { kind: "bonus_heal", id: "heal", iconKey: "item_coffee", name: "特大杯鳄鱼眼泪", tag: "续航补给", desc: "立刻恢复 55% 血量，并额外获得 +350 昧心钱！", pairHint: "" },
        { kind: "bonus_atk", id: "atk", iconKey: "p_heart", name: "无底线狂暴强化", tag: "无尽成长", desc: "全武器永久伤害额外 +14%！", pairHint: "" },
        { kind: "bonus_shield", id: "shield", iconKey: "p_mask", name: "厚颜无耻白莲盾", tag: "无尽保命", desc: "获得 45 点虚伪护盾 + 翻滚立刻刷新！", pairHint: "" },
      ];
    }

    const chosen = [];
    const avail = [...pool];
    while (chosen.length < 3 && avail.length > 0) {
      const sum = avail.reduce((s, it) => s + it.weight, 0);
      let r = Math.random() * sum;
      let pickIdx = 0;
      for (let i = 0; i < avail.length; i++) {
        r -= avail[i].weight;
        if (r <= 0) { pickIdx = i; break; }
      }
      chosen.push(avail.splice(pickIdx, 1)[0]);
    }
    return chosen;
  }

  applyUpgrade(choice) {
    if (choice.kind === "weapon") {
      if (!this.weapons[choice.id]) {
        this.weapons[choice.id] = { lv: 1, evolved: false, overLv: 0, cd: 0.2 };
        this.damageByWeapon[choice.id] = this.damageByWeapon[choice.id] || 0;
      } else {
        this.weapons[choice.id].lv = Math.min(MAX_WEAPON_LV, this.weapons[choice.id].lv + 1);
      }
    } else if (choice.kind === "evo_break" && this.weapons[choice.id]) {
      this.weapons[choice.id].overLv = (this.weapons[choice.id].overLv || 0) + 1;
    } else if (choice.kind === "passive") {
      const oldMax = this.getStats().maxHp;
      this.passives[choice.id] = Math.min(MAX_PASSIVE_LV, (this.passives[choice.id] || 0) + 1);
      const newMax = this.getStats().maxHp;
      this.player.maxHp = newMax;
      if (newMax > oldMax) this.player.hp += newMax - oldMax;
    } else if (choice.kind === "bonus_heal") {
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + Math.round(this.player.maxHp * 0.55));
      this.player.coins += 350;
    } else if (choice.kind === "bonus_atk") {
      this._extraDmgBoost = (this._extraDmgBoost || 0) + 0.14;
    } else if (choice.kind === "bonus_shield") {
      this.player.shield = Math.min(90, (this.player.shield || 0) + 45);
      this.player.dashCd = 0;
    }
    this.paused = false;
    this.setMood("smug", 1.4);
    if (Math.random() < 0.28) this.triggerPlayerShamelessQuote();
    this.emitHud();
  }

  openBossChest() {
    const rewards = [];
    for (const [wid, st] of Object.entries(this.weapons)) {
      const def = WEAPONS[wid];
      if (st.lv >= EVO_MIN_WEAPON_LV && !st.evolved && (this.passives[def.pairPassive] || 0) >= 1) {
        st.evolved = true;
        st.overLv = st.overLv || 0;
        rewards.push({
          isEvolution: true,
          iconKey: def.evoIconKey,
          name: def.evoName,
          tag: "★ 超武进化成功！",
          desc: def.evoDesc,
        });
        break;
      }
    }

    const extraCount = rewards.length > 0 ? 1 : 2;
    for (let i = 0; i < extraCount; i++) {
      const choices = this.buildUpgradeChoices();
      if (choices.length > 0) {
        const picked = choices[Math.floor(Math.random() * choices.length)];
        this.applyUpgrade(picked);
        rewards.push({
          isEvolution: false,
          iconKey: picked.iconKey,
          name: picked.name,
          tag: picked.tag,
          desc: picked.desc,
        });
      }
    }

    const healAmt = Math.round(this.player.maxHp * 0.42);
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + healAmt);
    this.player.coins += 450;
    rewards.push({
      isEvolution: false,
      iconKey: "drop_cash_red",
      name: "道德灰色赃款包",
      tag: "+450 昧心钱 & 回血",
      desc: `刚好卡在立案线以下！顺手恢复 ${healAmt} 点血量！`,
    });

    this.paused = true;
    this.clearInput();
    const hasEvo = rewards.some((r) => r.isEvolution);
    sound.playChestOpen(hasEvo);
    this.cb.onChest?.(rewards, hasEvo);
    this.emitHud();
  }

  // ==================== 龙小弟 NPC + 女 Boss【景三】伪装伏击 + 地图奇遇祭坛 ====================
  spawnNpcNearPlayer(dist = 360, forceDisguise = null) {
    const ang = Math.random() * Math.PI * 2;
    const jingsanAlive = this.activeBosses.some((b) => !b.dead && b.id === "boss_jingsan");
    let isDisguise = false;
    if (forceDisguise === true) {
      isDisguise = true;
    } else if (forceDisguise === false) {
      isDisguise = false;
    } else if (!jingsanAlive) {
      if (this.jingsanAmbushedCount === 0 && (this.npcCountMet >= 1 || this.time >= 32)) {
        isDisguise = true; // 保证每局第二个龙小弟必触发女 Boss 景三伪装突袭！
      } else if (this.jingsanAmbushedCount > 0 && Math.random() < 0.36) {
        isDisguise = true;
      }
    }
    this.npcs.push({
      x: this.player.x + Math.cos(ang) * dist,
      y: this.player.y + Math.sin(ang) * dist,
      r: 22,
      bob: Math.random() * 6,
      life: isDisguise ? 64 : 48,
      isJingsanDisguise: isDisguise,
    });
  }

  revealJingsanAmbush(npc) {
    const def = BOSS_DEFS.find((b) => b.id === "boss_jingsan");
    if (!def) return;
    this.jingsanAmbushedCount++;
    const dx = npc.x - this.player.x;
    const dy = npc.y - this.player.y;
    const d = Math.hypot(dx, dy) || 1;
    // 拉开 125px 露出扯帽破伪装起手，给玩家视觉惊艳感与走位躲开首波突袭弹的空间！
    const bx = this.player.x + (dx / d) * Math.max(125, d);
    const by = this.player.y + (dy / d) * Math.max(125, d);
    const scale = (1 + this.time / 240) * (this.endlessMode ? Math.pow(1.65, this.endlessCycle) : 1) * (this.szustBranch ? 1.55 : 1);
    const boss = this.spawnBoss(def, scale, bx, by);
    if (boss) {
      this.spawnParticles(bx, by - 24, "#ff5c93", 18, 220);
      this.flashAlpha = 0.2;
      this.addSpeechBubble(boss, ENEMY_ROAST_LINES.jingsan[0], "rgba(44, 12, 32, 0.94)", "#ff72a8", 3.6);
      // 识破瞬间立刻朝龙哥挥出一波 5 发迎面扇形突袭弹！
      const baseA = Math.atan2(this.player.y - by, this.player.x - bx);
      for (let i = 0; i < 5; i++) {
        const a = baseA + (i - 2) * 0.19;
        this.pushEnemyProj({
          x: bx, y: by - 24,
          vx: Math.cos(a) * 265, vy: Math.sin(a) * 265,
          r: 9, dmg: Math.round(boss.dmg * 0.85),
          kind: "sakura", sprite: "proj_sakura", eliteBullet: true, life: 2.9,
        });
      }
      boss.skillTimer = 1.6;
    }
  }

  spawnRelicNearPlayer(dist = 430) {
    const ang = Math.random() * Math.PI * 2;
    const kind = this.szustBranch || Math.random() < 0.5 ? "szust_booth" : "cos_spotlight";
    const def = RELIC_TYPES[kind];
    this.relics.push({
      kind,
      sprite: def.sprite,
      color: def.color,
      label: def.label,
      x: this.player.x + Math.cos(ang) * dist,
      y: this.player.y + Math.sin(ang) * dist,
      r: 26,
      bob: Math.random() * 6,
      life: 55,
    });
  }

  triggerRelicInteraction(relic) {
    sound.playRelic();
    if (relic.kind === "cos_spotlight") {
      this.spotlightBuffTimer = 15.0;
      this.spawnParticles(relic.x, relic.y - 20, "#ff85d8", 16, 200);
      this.addFloatText(this.player.x, this.player.y - 62, "📸 补光灯狂潮：攻速+22% 暴击+20%！", "#ff9be4", true);
      this.cb.onToast?.("📸 触发【漫展修图补光灯塔】！", "15秒内全武器攻速+22%、暴击+20%、昧心钱+50%，但全场怪物加速狂暴！", 4.2);
      return;
    }

    // 深科大404野鸡招生亭：高风险高回报抉择事件！
    this.paused = true;
    this.clearInput();
    this.cb.onNpcEvent?.({
      type: "relic",
      avatarKey: "relic_szust_booth",
      title: "🎓 奇遇：『深圳科技大学』404 野鸡招生亭",
      quote: "“龙哥！只要再 PS 一张『深圳科技大学』特聘教授证，就能让伤害暴涨——不过学信网打假怪也会立刻变厚！”",
      coins: this.player.coins,
      options: [
        {
          id: "relic_szust_greed",
          label: "📜 狂印 404 假文凭（全伤 +22% / 敌血 +20%）",
          desc: "高风险高回报！全武器永久伤害 +22%，同时刷出一支深科大故障分身校友并提高后续怪物血量！",
        },
        {
          id: "relic_szust_safe",
          label: "🔥 当场销毁假档案（回血 50% + 35 护盾 + 220 钱）",
          desc: "稳健保命！立刻恢复 50% 最大血量、获得 35 点护盾与 220 昧心钱。",
        },
      ],
    });
  }

  addStatusEffect(eff) {
    const idx = this.statusEffects.findIndex((x) => x.id === eff.id);
    if (idx >= 0) this.statusEffects[idx] = { ...eff };
    else this.statusEffects.push({ ...eff });
  }

  triggerRandomEvent(forcedId = null) {
    const pool = forcedId
      ? RANDOM_EVENTS.filter((e) => e.id === forcedId)
      : RANDOM_EVENTS.filter((e) => e.id !== this.lastRandomEventId);
    const ev = pool[Math.floor(Math.random() * pool.length)] || RANDOM_EVENTS[0];
    this.lastRandomEventId = ev.id;
    this.pendingRandomEvent = ev;
    this.paused = true;
    this.clearInput();
    sound.playNpc();
    this.cb.onNpcEvent?.({
      type: "random_event",
      avatarKey: ev.avatarKey,
      title: ev.title,
      quote: ev.quote,
      coins: this.player.coins,
      options: ev.options.map((op) => ({
        id: `re_${ev.id}__${op.id}`,
        label: op.label,
        desc: op.desc,
        disabled: op.cost ? this.player.coins < op.cost : false,
      })),
    });
  }

  resolveRandomEventChoice(evId, optId, forcedRoll = null) {
    const p = this.player;
    const ev = RANDOM_EVENTS.find((x) => x.id === evId);
    const opt = ev?.options.find((o) => o.id === optId);
    this.pendingRandomEvent = null;
    let triggeredSubModal = false;
    if (!ev || !opt) return false;

    const roll = forcedRoll !== null ? forcedRoll : Math.random();
    const isGood = typeof opt.goodChance === "number" ? roll < opt.goodChance : true;

    if (evId === "academic_expose") {
      if (optId === "gamble_bluff") {
        if (isGood) {
          this._extraDmgBoost = (this._extraDmgBoost || 0) + 0.2;
          p.coins += 240;
          sound.playLevelUp();
          this.cb.onToast?.("✨ 吉！死鸭子嘴硬居然蒙混过关！", "忽悠住新群友：永久全伤 +20%，顺手赚了 +240 昧心钱！", 4.5);
          this.addFloatText(p.x, p.y - 62, "✨ 嘴硬成功：全伤+20% +240钱", "#8ff7c5", true);
        } else {
          const loss = Math.max(1, Math.round(p.maxHp * 0.2));
          p.hp = Math.max(1, p.hp - loss);
          this.addStatusEffect({ id: "academic_shame", label: "🎓 学业穿帮手抖(冷却+20%)", positive: false, timer: 25, cdMod: 1.2 });
          for (let i = 0; i < 3; i++) {
            const a = (i / 3) * Math.PI * 2;
            this.spawnEnemy("mech_splitter", p.x + Math.cos(a) * 280, p.y + Math.sin(a) * 280, 1.0, false);
          }
          sound.playHurt();
          this.cb.onToast?.("💀 凶！学业造假彻底穿帮社死！", `掉血 -${loss}，25秒冷却变慢 +20%，并引来 3 只深科大404故障校友！`, 4.8);
          this.addFloatText(p.x, p.y - 62, `💀 穿帮破防 -${loss}血`, "#ff596a", true);
        }
      } else if (optId === "pay_pr" && p.coins >= 180) {
        p.coins -= 180;
        p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * 0.25));
        p.shield = Math.min(90, (p.shield || 0) + 18);
        this.cb.onToast?.("💸 水军删帖控评成功", "花 180 昧心钱稳住局势，回血 25% + 18 护盾！", 3.6);
      } else {
        this.addStatusEffect({ id: "play_dead", label: "🏃 退群装死(伤-12% 速+8%)", positive: false, timer: 22, dmgMod: -0.12, spdMod: 1.08 });
        this.cb.onToast?.("🏃 光速退群装死", "22秒内伤害 -12%，逃命移速 +8%。", 3.4);
      }
    } else if (evId === "rant_post") {
      if (optId === "gamble_rant") {
        if (isGood) {
          this.addStatusEffect({ id: "rant_viral", label: "🔥 暴言黑红流量(攻速+26% 暴+18%)", positive: true, timer: 35, cdMod: 0.74, critMod: 0.18, greedMod: 1.6 });
          triggeredSubModal = this.gainXp(180);
          sound.playLevelUp();
          this.cb.onToast?.("✨ 吉！暴言挂人意外吃满黑红流量！", "35秒内攻速 +26%、暴击 +18%、拾钱 +60%，白嫖 +180 XP！", 4.8);
          this.addFloatText(p.x, p.y - 62, "🔥 黑红爆火：攻速暴击飙升！", "#ffe066", true);
        } else {
          this.addStatusEffect({ id: "rant_backfire", label: "💀 暴言反噬(承伤+25%)", positive: false, timer: 30, takenMod: 1.25 });
          for (let i = 0; i < 3; i++) {
            const a = (i / 3) * Math.PI * 2;
            const k = i === 0 ? "mech_reflector" : i === 1 ? "mech_vampire" : "mech_warden";
            this.spawnEnemy(k, p.x + Math.cos(a) * 300, p.y + Math.sin(a) * 300, 1.05, true);
          }
          sound.playBossWarn();
          this.cb.onToast?.("💀 凶！暴言挂人彻底翻车全网炎上！", "30秒内受到伤害 +25%，并引来红眼机制怪小队围剿！", 4.8);
          this.addFloatText(p.x, p.y - 62, "💀 暴言翻车：全网集火！", "#ff4d61", true);
        }
      } else if (optId === "gamble_victim") {
        if (isGood) {
          p.shield = Math.min(95, (p.shield || 0) + 48);
          p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * 0.28));
          sound.playLevelUp();
          this.cb.onToast?.("✨ 吉！『杀死过去的自己』骗到同情！", "获得 48 点厚颜护盾 + 回血 28%！", 4.0);
        } else {
          const loss = Math.max(1, Math.round(p.maxHp * 0.15));
          p.hp = Math.max(1, p.hp - loss);
          p.coins = Math.max(0, p.coins - 110);
          sound.playHurt();
          this.cb.onToast?.("💀 凶！网友根本不吃洗白小作文！", `被群嘲掉血 -${loss}，并损失 110 昧心钱！`, 4.0);
        }
      } else {
        const loss = Math.max(1, Math.round(p.hp * 0.1));
        p.hp = Math.max(1, p.hp - loss);
        this.cb.onToast?.("🤐 忍气吞声憋出内伤", `掉了 ${loss} 点血，但躲过全网炎上。`, 3.2);
      }
    } else if (evId === "sailor_voice") {
      if (optId === "gamble_act") {
        if (isGood) {
          this._permCdMult = Math.max(0.65, (this._permCdMult || 1) * 0.93);
          this._permSpdMult = (this._permSpdMult || 1) * 1.05;
          sound.playLevelUp();
          this.cb.onToast?.("✨ 吉！强行夹嗓子竟然蒙混过关！", "厚脸皮大突破：永久攻速冷却 -7%，移速 +5%！", 4.4);
        } else {
          this.addStatusEffect({ id: "voice_cracked", label: "🎀 漏原声社死(移速-22%)", positive: false, timer: 18, spdMod: 0.78 });
          for (let i = 0; i < 3; i++) {
            const a = (i / 3) * Math.PI * 2;
            this.spawnEnemy(i % 2 === 0 ? "cos_photog" : "bestie", p.x + Math.cos(a) * 280, p.y + Math.sin(a) * 280, 1.0, false);
          }
          sound.playHurt();
          this.cb.onToast?.("💀 凶！原声响彻漫展当场社死！", "18秒移速 -22%，漫展摄影师与拆穿先锋围了上来！", 4.4);
        }
      } else if (optId === "pay_battery" && p.coins >= 150) {
        p.coins -= 150;
        p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * 0.25));
        this.addStatusEffect({ id: "voice_charged", label: "⚡ 满电夹子音(攻速+15%)", positive: true, timer: 18, cdMod: 0.85 });
        this.cb.onToast?.("⚡ 急租充电宝救场成功！", "花 150 钱回血 25%，18秒攻速 +15%！", 3.6);
      }
    } else if (evId === "edge_fundraise") {
      if (optId === "gamble_scam") {
        if (isGood) {
          p.coins += 460;
          const wIds = Object.keys(this.weapons);
          const pick = wIds[Math.floor(Math.random() * wIds.length)];
          if (pick && this.weapons[pick]) {
            if (this.weapons[pick].evolved) this.weapons[pick].overLv = (this.weapons[pick].overLv || 0) + 1;
            else this.weapons[pick].lv = Math.min(MAX_WEAPON_LV, this.weapons[pick].lv + 1);
          }
          sound.playChestOpen(false);
          this.cb.onToast?.("✨ 吉！擦边募捐精准卡线大暴富！", "立得 +460 昧心钱，并免费强化了 1 件现有武器！", 4.5);
        } else {
          const lostCoins = Math.round(p.coins * 0.35);
          p.coins = Math.max(0, p.coins - lostCoins);
          this.addStatusEffect({ id: "scam_exposed", label: "📉 募捐翻车(伤害-18%)", positive: false, timer: 25, dmgMod: -0.18 });
          this.spawnEnemy("mech_reflector", p.x + 250, p.y, 1.1, true);
          sound.playHurt();
          this.cb.onToast?.("💀 凶！萌新早看过避雷贴反手举报！", `损失 ${lostCoins} 昧心钱，25秒伤害 -18%，并引来红眼反伤取证员！`, 4.6);
        }
      } else {
        p.shield = Math.min(90, (p.shield || 0) + 24);
        triggeredSubModal = this.gainXp(90);
        this.cb.onToast?.("🛡️ 稳健放弃擦边募捐", "获得 24 点虚伪护盾 + 90 经验！", 3.2);
      }
    } else if (evId === "group_mutiny") {
      if (optId === "gamble_muteall") {
        if (isGood) {
          this.enemyProjs = this.enemyProjs.filter((ep) => ep.abyssBullet);
          this._extraDmgBoost = (this._extraDmgBoost || 0) + 0.18;
          this._enemyHpCurseMult = (this._enemyHpCurseMult || 1) * 1.1;
          sound.playLevelUp();
          this.cb.onToast?.("✨ 吉！土皇帝全员禁言强行压场！", "清空普通敌弹、永久伤害 +18%（怪物血量 +10%）！", 4.5);
        } else {
          if (this.followers.length > 0) {
            this.followers.pop();
            this.cb.onToast?.("💀 凶！乱踢人把真龙小弟也踢跑了！", "失去了 1 名随行龙小弟，且 24 秒移速 -16%！", 4.6);
          } else {
            const loss = Math.max(1, Math.round(p.maxHp * 0.22));
            p.hp = Math.max(1, p.hp - loss);
            this.cb.onToast?.("💀 凶！全群暴动群起而攻！", `损失 ${loss} 血量，且 24 秒移速 -16%！`, 4.6);
          }
          this.addStatusEffect({ id: "group_mutiny_slow", label: "💬 内讧慌乱(移速-16%)", positive: false, timer: 24, spdMod: 0.84 });
          sound.playHurt();
        }
      } else if (optId === "pay_redpacket" && p.coins >= 200) {
        p.coins -= 200;
        p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * 0.38));
        p.shield = Math.min(90, (p.shield || 0) + 24);
        this.cb.onToast?.("💸 发群红包强行洗地成功", "花 200 钱回血 38% + 24 护盾！", 3.6);
      }
    }

    return triggeredSubModal;
  }
  triggerNpcInteraction() {
    this.npcCountMet++;
    this.paused = true;
    this.clearInput();
    sound.playNpc();

    const canRecruit = this.followers.length < 3;
    const canExpandSlot = this.maxWeapons < 10;
    this.cb.onNpcEvent?.({
      type: "normal",
      title: "🧢 路遇被画饼忽悠的「龙小弟」",
      quote: "“龙哥！群里的 Sakura 和波兰还有漫展那帮人都在追着骂你呢，但我相信你只是太清高了！需要我帮点啥？”",
      coins: this.player.coins,
      options: [
        {
          id: "recruit",
          label: canRecruit ? "🤝 画饼招募随行护卫（-160 昧心钱）" : "🤝 给随行小弟打鸡血（-140 昧心钱）",
          desc: canRecruit
            ? `招募 1 名永久随行龙小弟（当前 ${this.followers.length}/3）：自动吸钞票、发弹弓、危急替挡致命伤！`
            : "全随行龙小弟攻速与弹弓伤害永久 +30%！",
          disabled: this.player.coins < (canRecruit ? 160 : 140),
        },
        {
          id: "slot",
          label: canExpandSlot ? `🛒 黑心黑市：武器&被动上限 +1 槽（-260 钱）` : "🛒 黑心黑市：全武器伤害 +16%（-220 钱）",
          desc: canExpandSlot
            ? `把装备上限扩充至 ${this.maxWeapons + 1} 武器 + ${this.maxPassives + 1} 被动（最高 10 槽无尽神装！）`
            : "后期地狱增伤 +16% 并立刻恢复 45% 血量！",
          disabled: this.player.coins < (canExpandSlot ? 260 : 220),
        },
        {
          id: "freeload",
          label: "😏 嘴硬吹牛白嫖（免费）",
          desc: "洋洋得意表示“我又没犯罪”，顺手白嫖 +120 经验与 +60 昧心钱。",
        },
      ],
    });
  }

  resolveNpcChoice(optionId, forcedRoll = null) {
    const p = this.player;
    let triggeredSubModal = false;
    if (optionId && optionId.startsWith("re_")) {
      const raw = optionId.slice(3);
      const sep = raw.indexOf("__");
      if (sep > 0) {
        triggeredSubModal = this.resolveRandomEventChoice(raw.slice(0, sep), raw.slice(sep + 2), forcedRoll);
      }
      if (!triggeredSubModal) this.paused = false;
      this.emitHud();
      return triggeredSubModal;
    }
    if (optionId === "recruit") {
      if (this.followers.length < 3 && p.coins >= 160) {
        p.coins -= 160;
        this.recruitedEver = true;
        const a = (this.followers.length / 3) * Math.PI * 2;
        this.followers.push({
          x: p.x + Math.cos(a) * 44,
          y: p.y + Math.sin(a) * 44,
          ang: a,
          shootCd: 0.6,
          dmgBoost: 1,
          facing: 1,
        });
        this.addFloatText(p.x, p.y - 60, "🧢 招募到呆萌龙小弟！", "#72f5b4", true);
      } else if (p.coins >= 140) {
        p.coins -= 140;
        this.followers.forEach((f) => (f.dmgBoost *= 1.3));
        this.addFloatText(p.x, p.y - 60, "🧢 小弟狂热加成 +30%！", "#ffe066", true);
      }
    } else if (optionId === "slot") {
      if (this.maxWeapons < 10 && p.coins >= 260) {
        p.coins -= 260;
        this.maxWeapons++;
        this.maxPassives++;
        this.addFloatText(p.x, p.y - 60, `🔓 槽位突破至 ${this.maxWeapons} 格！`, "#ffe066", true);
      } else if (p.coins >= 220) {
        p.coins -= 220;
        this._extraDmgBoost = (this._extraDmgBoost || 0) + 0.16;
        p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * 0.45));
        this.addFloatText(p.x, p.y - 60, "🔥 黑市伤害 +16% & 回血！", "#ff8c66", true);
      }
    } else if (optionId === "freeload") {
      triggeredSubModal = this.gainXp(120);
      p.coins += 60;
      this.addFloatText(p.x, p.y - 54, "😏 嘴硬白嫖 +120XP", "#7ce0ff");
    } else if (optionId === "relic_szust_greed") {
      this._extraDmgBoost = (this._extraDmgBoost || 0) + 0.22;
      this._enemyHpCurseMult = (this._enemyHpCurseMult || 1) * 1.2;
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        this.spawnEnemy("mech_splitter", p.x + Math.cos(a) * 280, p.y + Math.sin(a) * 280, 1.0, false);
      }
      this.addFloatText(p.x, p.y - 60, "🎓 假文凭暴涨：全伤+22%！", "#72f0ff", true);
    } else if (optionId === "relic_szust_safe") {
      p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * 0.5));
      p.shield = Math.min(90, (p.shield || 0) + 35);
      p.coins += 220;
      this.addFloatText(p.x, p.y - 60, "🛡 销毁假档案：回血+护盾！", "#8ff7c5", true);
    }
    if (!triggeredSubModal) this.paused = false;
    this.emitHud();
    return triggeredSubModal;
  }

  // ==================== 命运分岔口：撤离结局 / 深圳科技大学新分支 / 无尽深渊轮回 ====================
  chooseMilestoneDecision(mode) {
    const choice = mode === true ? "endless" : mode === false ? "exit" : mode;
    if (choice === "exit") {
      this.running = false;
      sound.stopBgm();
      sound.playChestOpen(true);
      const ending = this.resolveEnding(true);
      this.cb.onVictory?.(this.getRunSummary(true, ending));
      return;
    }

    if (choice === "szust") {
      this.szustBranch = true;
      this.szustTimer = 0;
      this.szustBossSpawned = false;
      this.szustHuaiwanJoined = false;
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + Math.round(this.player.maxHp * 0.55));
      this.player.invulnTimer = 2.0;
      this.paused = false;
      sound.startBgm("boss");
      this.pickups.push({ x: this.player.x + 48, y: this.player.y, kind: "chest", bob: 0 });
      this.spawnRelicNearPlayer(320);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const k = i % 2 === 0 ? "mech_splitter" : "mech_reflector";
        this.spawnEnemy(k, this.player.x + Math.cos(a) * 340, this.player.y + Math.sin(a) * 340, 1.35, i === 0);
      }
      this.cb.onToast?.(
        "🎓 潜逃新分支：【深圳科技大学 · 404虚构校区】！",
        "龙哥钻进自己编造的野鸡名校装清高——学信网404故障校友、全机制怪与打假巡查官全面围剿！",
        5.8
      );
      this.triggerPlayerShamelessQuote(false);
      this.emitHud();
      return;
    }

    this.szustBranch = false;
    this.endlessMode = true;
    this.endlessCycle++;
    this.endlessDualSpawnedForCycle = false;
    this.nextLoopAt = this.time + 135;
    const availMods = ENDLESS_MODIFIERS.filter((m) => !this.endlessModifiers.includes(m.id));
    const nextMod = availMods.length > 0
      ? availMods[Math.floor(Math.random() * availMods.length)]
      : ENDLESS_MODIFIERS[Math.floor(Math.random() * ENDLESS_MODIFIERS.length)];
    if (!this.endlessModifiers.includes(nextMod.id)) {
      this.endlessModifiers.push(nextMod.id);
    }

    this.player.hp = Math.min(this.player.maxHp, this.player.hp + Math.round(this.player.maxHp * 0.5));
    this.player.invulnTimer = 2.0;
    this.paused = false;
    sound.startBgm("endless");
    this.pickups.push({ x: this.player.x + 48, y: this.player.y, kind: "chest", bob: 0 });
    this.cb.onToast?.(
      `🔥 无尽宿命深渊第 ${this.endlessCycle} 轮开启！`,
      `新增词条【${nextMod.label}】：怪物血墙指数暴涨，割草终归面临淮晚镇压！`,
      5.5
    );
    this.triggerPlayerShamelessQuote(true);
    this.emitHud();
  }

  resolveEnding(victory) {
    if (!victory) {
      const huaiwanPresent = this.activeBosses.some((b) => !b.dead && b.isHuaiwan);
      if (huaiwanPresent) return ENDINGS.death_huaiwan;
      if (this.endlessMode) return ENDINGS.death_endless;
      if (this.recruitedEver || this.npcCountMet >= 2) return ENDINGS.death_betrayal;
      if (this.weapons.qqdomain || this.weapons.blockwall) return ENDINGS.death_island;
      return ENDINGS.death_wheel;
    }
    if (this.szustCompleted && !this.endlessMode) return ENDINGS.win_szust;
    if (this.endlessCycle >= 1) return ENDINGS.win_emperor;
    return ENDINGS.win_shameless;
  }

  // ==================== 气泡骂龙 & 龙哥犯贱语录 ====================
  addSpeechBubble(target, text, bg = "rgba(24, 14, 24, 0.92)", border = "#ff789e", dur = 2.6) {
    if (this.speechBubbles.length >= 4) this.speechBubbles.shift();
    this.speechBubbles.push({ target, text, bg, border, life: dur, maxLife: dur });
  }

  triggerPlayerShamelessQuote(forceCore = false) {
    if (!forceCore && this.time - this._lastPlayerQuoteAt < 14) return;
    this._lastPlayerQuoteAt = this.time;
    const text = forceCore
      ? LONGGE_SHAMELESS_QUOTES[0]
      : LONGGE_SHAMELESS_QUOTES[Math.floor(Math.random() * LONGGE_SHAMELESS_QUOTES.length)];
    this.addSpeechBubble(this.player, text, "rgba(20, 24, 42, 0.94)", "#ffe066", 3.4);
  }

  spawnParticles(x, y, color, count = 6, speed = 160) {
    if (this.particles.length >= 55) return;
    const n = Math.min(count, 55 - this.particles.length, 10);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (0.35 + Math.random() * 0.65) * speed;
      this.particles.push({
        x, y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 2.2 + Math.random() * 2.2,
        color,
        life: 0.18 + Math.random() * 0.18,
        maxLife: 0.36,
      });
    }
  }

  addFloatText(x, y, text, color = "#fff", big = false) {
    if (!big && this.floatTexts.length >= 18) return;
    if (this.floatTexts.length >= 24) this.floatTexts.shift();
    this.floatTexts.push({ x, y, text, color, big, vy: -42, life: 0.62, maxLife: 0.62 });
  }

  pushEnemyProj(proj) {
    if (this.enemyProjs.length >= 85) {
      if (!proj.eliteBullet && !proj.abyssBullet) return;
      // 高危 Boss/淮晚弹幕优先覆盖最旧普通弹
      const idx = this.enemyProjs.findIndex((ep) => !ep.eliteBullet && !ep.abyssBullet);
      if (idx >= 0) this.enemyProjs.splice(idx, 1);
      else return;
    }
    this.enemyProjs.push(proj);
  }

  // 每帧一次性构建复用空间哈希网格（O(N)），给敌人分离、投射物命中与范围伤害共享！
  rebuildEnemyGrid() {
    for (const bucket of this._enemyGrid.values()) bucket.length = 0;
    const cell = 96;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.dead) continue;
      const k = ((Math.floor(e.x / cell) + 32768) << 16) | ((Math.floor(e.y / cell) + 32768) & 0xffff);
      let list = this._enemyGrid.get(k);
      if (!list) {
        list = [];
        this._enemyGrid.set(k, list);
      }
      list.push(e);
    }
  }

  forEachEnemyInRadius(x, y, r, fn) {
    const cell = 96;
    const minGx = Math.floor((x - r) / cell);
    const maxGx = Math.floor((x + r) / cell);
    const minGy = Math.floor((y - r) / cell);
    const maxGy = Math.floor((y + r) / cell);
    for (let gx = minGx; gx <= maxGx; gx++) {
      const hx = (gx + 32768) << 16;
      for (let gy = minGy; gy <= maxGy; gy++) {
        const list = this._enemyGrid.get(hx | ((gy + 32768) & 0xffff));
        if (!list || list.length === 0) continue;
        for (let i = 0; i < list.length; i++) {
          const e = list[i];
          if (!e.dead) fn(e);
        }
      }
    }
  }

  setMood(mood, dur = 1.2) {
    if (this.player.dead) return;
    this.player.mood = mood;
    this.player.moodTimer = dur;
  }

  gainXp(amount) {
    const p = this.player;
    const st = this.getStats();
    p.xp += amount * st.xpMult;
    if (p.xp >= p.xpNeed) {
      p.xp -= p.xpNeed;
      p.level++;
      p.xpNeed = Math.round(32 + p.level * 24 + Math.pow(p.level, 1.42) * 6.5);
      this.paused = true;
      this.clearInput();
      sound.playLevelUp();
      this.cb.onLevelUp?.(this.buildUpgradeChoices(), p.level);
      return true;
    }
    return false;
  }

  // ==================== 主循环更新（单帧缓存属性 + 共享空间网格） ====================
  update(dt) {
    if (!this.running || this.paused) return;

    this.time += dt;
    if (this.spotlightBuffTimer > 0) this.spotlightBuffTimer = Math.max(0, this.spotlightBuffTimer - dt);
    if (this.ebikeTimer > 0) this.ebikeTimer = Math.max(0, this.ebikeTimer - dt);
    if (this.superBatteryTimer > 0) this.superBatteryTimer = Math.max(0, this.superBatteryTimer - dt);
    if (this.timeStopTimer > 0) this.timeStopTimer = Math.max(0, this.timeStopTimer - dt);
    if (this.activeCombo) {
      this.activeCombo.timer -= dt;
      if (this.activeCombo.timer <= 0) this.activeCombo = null;
    }
    this.player.ebikeTimer = this.ebikeTimer;
    this.player.comboId = this.activeCombo?.id || "";
    for (let i = 0; i < this.statusEffects.length; i++) this.statusEffects[i].timer -= dt;
    compactInPlace(this.statusEffects, (ef) => ef.timer > 0);
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 30);
    if (this.flashAlpha > 0) this.flashAlpha = Math.max(0, this.flashAlpha - dt * 2.5);
    this._st = this.getStats();

    // 局内随机突发运营事件计时（正负向随机风险抉择，增加运营博弈难度！）
    this.randomEventTimer -= dt;
    if (this.randomEventTimer <= 0 && !this.player.dead) {
      this.randomEventTimer = 54 + Math.random() * 10;
      this.triggerRandomEvent();
      return;
    }

    this.updateWaveDirector(dt);
    if (!this.running || this.paused) return;
    this.updatePlayer(dt);
    if (!this.running || this.paused) return;
    this.rebuildEnemyGrid();
    this.updateFollowers(dt);
    updateAllWeapons(this, dt);
    if (!this.running || this.paused) return;
    this.updateEnemies(dt);
    if (!this.running || this.paused) return;
    this.rebuildEnemyGrid();
    this.updateProjectiles(dt);
    if (!this.running || this.paused) return;
    this.updateSummonsAndBombs(dt);
    if (!this.running || this.paused) return;
    this.updateEnemyProjectiles(dt);
    if (!this.running || this.paused) return;
    this.updateZonesAndEffects(dt);
    if (!this.running || this.paused) return;
    if (this.updateGemsAndPickups(dt)) return;
    this.updateParticles(dt);

    this.emitHud();
  }

  spawnGroupDuoElites() {
    const p = this.player;
    const baseA = Math.random() * Math.PI * 2;
    const dist = Math.min(this.viewW, this.viewH) * 0.44 + 120;
    const sak = this.spawnEnemy("sakura", p.x + Math.cos(baseA) * dist, p.y + Math.sin(baseA) * dist, 1.0, true);
    const pol = this.spawnEnemy("poland", p.x + Math.cos(baseA + 0.55) * dist, p.y + Math.sin(baseA + 0.55) * dist, 1.0, true);
    sound.playBossWarn();
    this.cb.onToast?.(
      "⚠️ 群友双子精英【Sakura】&【波兰】联手突袭！",
      "高血霸体 + 樱红/红白弹幕齐射，靠近还会疯狂开骂小饿龙！",
      4.8
    );
    if (sak) this.addSpeechBubble(sak, ENEMY_ROAST_LINES.sakura[0], "rgba(42, 14, 34, 0.94)", "#ff8cc6", 3.2);
    if (pol) this.addSpeechBubble(pol, ENEMY_ROAST_LINES.poland[0], "rgba(42, 12, 20, 0.94)", "#ff5c6c", 3.2);
  }

  updateWaveDirector(dt) {
    while (this.nextBannerIdx < PHASE_BANNERS.length && this.time >= PHASE_BANNERS[this.nextBannerIdx].t) {
      const b = PHASE_BANNERS[this.nextBannerIdx++];
      this.cb.onToast?.(b.title, b.sub, 4.6);
    }

    // 定期成对空降群友双子精英：Sakura & 波兰！
    this.duoSpawnTimer -= dt;
    if (this.duoSpawnTimer <= 0) {
      this.duoSpawnTimer = this.endlessMode ? Math.max(30, 44 - this.endlessCycle * 3) : 58;
      const existingDuo = this.enemies.filter((e) => !e.dead && e.namedElite).length;
      if (existingDuo < (this.endlessMode ? 4 : 2)) {
        this.spawnGroupDuoElites();
      }
    }

    // 350s 网友 + 漫展联合 22 人精英包围环
    if (!this.ringEventTriggered && this.time >= 350) {
      this.ringEventTriggered = true;
      sound.playBossWarn();
      const count = 22;
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2;
        const k = i % 4 === 0 ? "mech_splitter" : i % 4 === 1 ? "cos_coser" : i % 4 === 2 ? "cos_photog" : "creditor";
        this.spawnEnemy(k, this.player.x + Math.cos(ang) * 390, this.player.y + Math.sin(ang) * 390, 1.05, i % 6 === 0);
      }
    }

    // 深圳科技大学（404虚构校区）专属后期分支导演！
    if (this.szustBranch) {
      this.szustTimer += dt;
      if (!this.szustBossSpawned && this.szustTimer >= 24) {
        this.szustBossSpawned = true;
        const dean = BOSS_DEFS.find((b) => b.id === "boss_szust");
        if (dean) this.spawnBoss(dean, 1.15);
      }
      if (!this.szustHuaiwanJoined && this.szustTimer >= 46) {
        this.szustHuaiwanJoined = true;
        const qDef = BOSS_DEFS.find((b) => b.id === "boss_qinchuan");
        if (qDef && !this.activeBosses.some((b) => !b.dead && (b.id === "boss_qinchuan" || b.isHuaiwan))) {
          const hb = this.spawnBoss(qDef, 1.35);
          if (hb) this.transformToHuaiwan(hb, true);
        }
      }
    } else if (!this.endlessMode) {
      // 第 1 轮定时大 Boss（含 75s 技术组长 / 125s 虹夏 / 175s 副群主 / 225s 秦川→淮晚 / 280s 漫展总督察！）
      for (const bdef of BOSS_DEFS) {
        if (typeof bdef.spawnTime === "number" && this.time >= bdef.spawnTime && !this.spawnedBossIds.has(bdef.id)) {
          this.spawnedBossIds.add(bdef.id);
          this.spawnBoss(bdef, 1);
        }
      }
    } else {
      // 无尽深渊：每轮末双 Boss + 宿命纯黑【淮晚】周期性镇压（割草终归会输！）
      if (this.time >= this.nextLoopAt && this.activeBosses.length === 0 && !this.endlessDualSpawnedForCycle) {
        this.endlessDualSpawnedForCycle = true;
        const scale = Math.pow(1.52, this.endlessCycle);
        const b4 = BOSS_DEFS.find((b) => b.id === "boss4");
        const b5 = BOSS_DEFS.find((b) => b.id === "boss5");
        if (b4) this.spawnBoss(b4, scale);
        if (b5) this.spawnBoss(b5, scale * 1.1);
        this.cb.onToast?.(
          `💀 无尽双 Boss 降临 (第 ${this.endlessCycle} 轮)！`,
          "【虚伪心魔】与【终极清算天平使】联手降临，挑战更长无尽纪录！",
          5.5
        );
      }

      this.huaiwanCurseTimer -= dt;
      if (this.huaiwanCurseTimer <= 0) {
        this.huaiwanCurseTimer = Math.max(40, 72 - this.endlessCycle * 6);
        if (!this.activeBosses.some((b) => !b.dead && b.isHuaiwan)) {
          const qDef = BOSS_DEFS.find((b) => b.id === "boss_qinchuan");
          if (qDef) {
            const scale = Math.pow(1.55, this.endlessCycle) * 1.15;
            const hb = this.spawnBoss(qDef, scale);
            if (hb) this.transformToHuaiwan(hb, true);
          }
        }
      }

      if (this.endlessModifiers.includes("judgement")) {
        this.judgementTimer -= dt;
        if (this.judgementTimer <= 0) {
          this.judgementTimer = Math.max(2.6, 4.8 - this.endlessCycle * 0.4);
          for (let i = 0; i < 3; i++) {
            const a = Math.random() * Math.PI * 2;
            const d = i === 0 ? 18 : 95 + Math.random() * 140;
            this.bossBeams.push({
              x: this.player.x + Math.cos(a) * d,
              y: this.player.y + Math.sin(a) * d,
              r: 52,
              warn: 0.9,
              active: 0.3,
              hit: false,
            });
          }
        }
      }
    }

    // 吸血鬼幸存者式高性能刷怪：大幅下调同屏怪数上限，靠高血量 + 4大机制怪制造强压迫感！
    this.spawnTimer -= dt;
    const baseCap = this.time < 55 ? 36 : this.time < 135 ? 58 : 74;
    const cap = this.endlessMode ? Math.min(92, 74 + this.endlessCycle * 6) : this.szustBranch ? 78 : baseCap;
    const interval = this.endlessMode
      ? Math.max(0.24, 0.34 - this.endlessCycle * 0.02)
      : this.time < 45 ? 0.65 : this.time < 130 ? 0.46 : 0.34;

    if (this.spawnTimer <= 0 && this.enemies.length < cap) {
      this.spawnTimer = interval;
      const batch = this.endlessMode ? 4 : this.time < 55 ? 2 : 3;
      const eliteChance = this.endlessMode
        ? Math.min(0.45, 0.24 + this.endlessCycle * 0.06 + (this.endlessModifiers.includes("armor") ? 0.1 : 0))
        : this.szustBranch ? 0.24 : this.time > 140 ? 0.16 : this.time > 50 ? 0.07 : 0;

      for (let i = 0; i < batch; i++) {
        const kind = this.pickEnemyKindForTime(this.time);
        this.spawnEnemy(kind, null, null, 1, Math.random() < eliteChance);
      }
    }

    this.propSpawnTimer -= dt;
    if (this.propSpawnTimer <= 0 && this.props.length < 4) {
      this.propSpawnTimer = 11.5;
      this.spawnPropNearPlayer(420 + Math.random() * 240);
      if (this.obstacles.length < 12) this.spawnObstacleNearPlayer(540 + Math.random() * 240);
    }

    this.npcSpawnTimer -= dt;
    if (this.npcSpawnTimer <= 0 && this.npcs.length < 1) {
      this.npcSpawnTimer = 32;
      this.spawnNpcNearPlayer(370 + Math.random() * 130);
      this.cb.onToast?.("🧢 地图出现「龙小弟」身影！", "顺着青色雷达过去互动——小心里面可能藏着伪装的女 Boss【景三】！", 3.8);
    }

    this.relicSpawnTimer -= dt;
    if (this.relicSpawnTimer <= 0 && this.relics.length < 1) {
      this.relicSpawnTimer = 46;
      this.spawnRelicNearPlayer(420 + Math.random() * 140);
    }

    // 定期在街区刷新趣味街机道具 & 【双道具融合补给箱】（方便主动触发 6 大道具组合技！）
    this.streetItemTimer -= dt;
    if (this.streetItemTimer <= 0) {
      this.streetItemTimer = 26;
      const existingSpecial = this.pickups.filter((pk) => pk.kind === "ebike" || pk.kind === "superbattery" || pk.kind === "timestop" || pk.kind === "fakepacket" || pk.kind === "combo_box").length;
      if (existingSpecial < 3) {
        const ang = Math.random() * Math.PI * 2;
        const d = 270 + Math.random() * 130;
        if (Math.random() < 0.45) {
          this.pickups.push({ x: this.player.x + Math.cos(ang) * d, y: this.player.y + Math.sin(ang) * d, kind: "combo_box", bob: Math.random() * 6 });
        } else {
          const pool = ["ebike", "superbattery", "timestop", "fakepacket"];
          const kind = pool[Math.floor(Math.random() * pool.length)];
          this.pickups.push({ x: this.player.x + Math.cos(ang) * d, y: this.player.y + Math.sin(ang) * d, kind, bob: Math.random() * 6 });
        }
      }
    }

    // 定期空降抽象精英【紫薯精·灭霸】（打响指公平随机消灭一半生命！）
    this.thanosSpawnTimer -= dt;
    if (this.thanosSpawnTimer <= 0) {
      this.thanosSpawnTimer = this.endlessMode ? 55 : 85;
      const thanosAlive = this.enemies.some((e) => !e.dead && e.kind === "meme_thanos");
      if (!thanosAlive) {
        const a = Math.random() * Math.PI * 2;
        const th = this.spawnEnemy("meme_thanos", this.player.x + Math.cos(a) * 380, this.player.y + Math.sin(a) * 380, 1.0, true);
        if (th) {
          sound.playBossWarn();
          this.addSpeechBubble(th, ENEMY_ROAST_LINES.thanos[0], "rgba(32, 12, 48, 0.94)", "#c878ff", 3.6);
          this.cb.onToast?.("🟣 抽象精英【紫薯精·灭霸】空降！", "高举无限手套准备打响指！躲开他的紫金响指圈——响指还会顺手消灭一半小怪！", 4.6);
        }
      }
    }
  }

  pickEnemyKindForTime(t) {
    const r = Math.random();
    if (this.szustBranch) {
      if (r < 0.22) return "mech_splitter";
      if (r < 0.34) return "mech_reflector";
      if (r < 0.44) return "mech_vampire";
      if (r < 0.54) return "mech_warden";
      if (r < 0.76) return "classmate";
      return "cos_coser";
    }
    if (t < 85) {
      if (r < 0.14) return "meme_naiwa";
      return r < 0.48 ? "colleague_m" : r < 0.80 ? "colleague_f" : "classmate";
    }
    if (t < 190) {
      if (r < 0.11) return "meme_naiwa";
      if (r < 0.21) return "meme_mjspider";
      if (r < 0.31) return "mech_reflector";
      if (r < 0.46) return "cos_photog";
      if (r < 0.68) return "colleague_f";
      if (r < 0.85) return "classmate";
      return "creditor";
    }
    if (t < 330 && !this.endlessMode) {
      if (r < 0.09) return "meme_naiwa";
      if (r < 0.18) return "meme_mjspider";
      if (r < 0.25) return "mech_reflector";
      if (r < 0.32) return "mech_vampire";
      if (r < 0.38) return "mech_warden";
      if (r < 0.44) return "mech_splitter";
      if (r < 0.58) return "cos_photog";
      if (r < 0.72) return "cos_coser";
      if (r < 0.84) return "creditor";
      return "bestie";
    }
    // 后期 & 无尽：爽快割草群怪 + 抽象梗三巨头 + 机制怪混编！
    if (r < 0.08) return "meme_naiwa";
    if (r < 0.16) return "meme_mjspider";
    if (r < 0.24) return "mech_reflector";
    if (r < 0.32) return "mech_vampire";
    if (r < 0.40) return "mech_splitter";
    if (r < 0.47) return "mech_warden";
    if (r < 0.62) return "cos_coser";
    if (r < 0.76) return "creditor";
    if (r < 0.88) return "bestie";
    return "guard";
  }

  spawnEnemy(kind, forcedX = null, forcedY = null, hpScale = 1, isElite = false, isClone = false) {
    const spec = ENEMY_TYPES[kind] || ENEMY_TYPES.colleague_m;
    const ang = Math.random() * Math.PI * 2;
    const dist = Math.max(this.viewW, this.viewH) * 0.55 + 65 + Math.random() * 80;
    const x = forcedX ?? this.player.x + Math.cos(ang) * dist;
    const y = forcedY ?? this.player.y + Math.sin(ang) * dist;

    // 阶梯式可控血量曲线：前 8 分钟畅快割草，深无尽(12~20分钟+)才逐步形成绝望血墙！
    const lateSurge = this.time > 200 ? Math.pow((this.time - 200) / 180, 1.45) * 0.85 : 0;
    const szustMult = this.szustBranch ? 1.28 : 1;
    const endlessHpMult = this.endlessMode ? Math.pow(1.48, this.endlessCycle) * (1 + Math.max(0, this.time - BASE_STAGE_DURATION) / 360) : 1;
    const endlessDmgMult = this.endlessMode ? Math.pow(1.24, this.endlessCycle) : 1;
    const namedElite = !!spec.namedElite;
    const eliteFlag = !isClone && (isElite || namedElite);
    const eliteHpMult = namedElite ? 1.85 : eliteFlag ? 2.5 : 1;
    const timeMult = (1 + this.time / 120 + lateSurge) * endlessHpMult * szustMult * (this._enemyHpCurseMult || 1) * hpScale * eliteHpMult;

    const hasteBonus = (this.endlessModifiers.includes("haste") ? 1.25 : 1) * (this.spotlightBuffTimer > 0 ? 1.15 : 1);
    const speedScale = (1 + Math.min(0.82, this.time / 480 + this.endlessCycle * 0.16)) * hasteBonus;

    const enemy = {
      kind,
      sprite: spec.sprite,
      label: spec.namedElite ? spec.label : isClone ? `404残影分身` : eliteFlag ? `红眼·${spec.label}` : spec.label,
      shortTag: spec.shortTag || "",
      tagColor: spec.tagColor || "#ff8c66",
      roastKey: spec.roastKey || "",
      roastCd: 1.5 + Math.random() * 3.5,
      mechanic: isClone ? "" : (spec.mechanic || ""),
      isClone,
      reflectActive: false,
      reflectTimer: 2.2 + Math.random() * 2.5,
      reflectShootCd: 0,
      vampireHealCd: 1.1,
      wardenCd: 3.4 + Math.random() * 2.4,
      naiwaLaughCd: 3.8 + Math.random() * 2.5,
      thanosSnapCd: 4.5,
      thanosSnapPrep: 0,
      x,
      y,
      vx: 0,
      vy: 0,
      kbx: 0,
      kby: 0,
      r: Math.round(spec.r * (isClone ? 0.78 : !namedElite && eliteFlag ? 1.22 : 1)),
      drawH: Math.round(spec.drawH * (isClone ? 0.74 : !namedElite && eliteFlag ? 1.24 : 1)),
      hp: Math.round(spec.hp * timeMult * (isClone ? 0.34 : 1)),
      maxHp: Math.round(spec.hp * timeMult * (isClone ? 0.34 : 1)),
      dmg: Math.round(spec.dmg * (1 + this.time / 270) * endlessDmgMult * (!namedElite && eliteFlag ? 1.4 : 1)),
      speed: spec.speed * speedScale * (isClone ? 1.28 : !namedElite && eliteFlag ? 1.14 : 1),
      xp: Math.round(spec.xp * (isClone ? 0.45 : !namedElite && eliteFlag ? 4.2 : 1)),
      ranged: !isClone && (!!spec.ranged || (eliteFlag && !spec.mechanic && Math.random() < 0.32)),
      bulletPattern: spec.bulletPattern || "fan3",
      projSprite: spec.projSprite || "proj_alert",
      spiralPhase: Math.random() * 6,
      charger: !!spec.charger || (!spec.mechanic && eliteFlag),
      shieldFront: !!spec.shieldFront,
      isElite: eliteFlag,
      namedElite,
      chargeCd: 3.2 + Math.random() * 2.2,
      chargePrep: 0,
      chargeRun: 0,
      chargeDirX: 0,
      chargeDirY: 0,
      shootCd: 1.6 + Math.random() * 1.4,
      facing: -1,
      hitFlash: 0,
      slowTimer: 0,
      stunTimer: 0,
      isBoss: false,
      dead: false,
    };
    this.enemies.push(enemy);
    return enemy;
  }

  spawnBoss(bdef, cycleScale = 1, forcedX = null, forcedY = null) {
    const ang = Math.random() * Math.PI * 2;
    const dist = Math.min(this.viewW, this.viewH) * 0.44 + 120;
    const hp = Math.round(bdef.hp * cycleScale * (this._enemyHpCurseMult || 1));
    const dmg = Math.round(bdef.dmg * (1 + this.endlessCycle * 0.28));
    const boss = {
      kind: bdef.id,
      id: bdef.id,
      name: this.endlessMode ? `[无尽Lv.${this.endlessCycle}] ${bdef.name}` : bdef.name,
      p2Name: bdef.p2Name ? (this.endlessMode ? `[无尽Lv.${this.endlessCycle}] ${bdef.p2Name}` : bdef.p2Name) : "",
      p2Quote: bdef.p2Quote || "",
      subtitle: bdef.subtitle,
      roastKey: bdef.roastKey || "",
      roastCd: 1.2,
      p1Sprite: bdef.p1Sprite,
      p2Sprite: bdef.p2Sprite,
      isMilestoneFinal: !!bdef.isMilestoneFinal && !this.endlessMode,
      isSzustBoss: !!bdef.isSzustBoss,
      isAmbushBoss: !!bdef.isAmbushBoss,
      isHongxia: !!bdef.isHongxia,
      hongxiaSkillCd: 2.2,
      hongxiaSkillIdx: 0,
      isTwoFormHuaiwan: !!bdef.isTwoFormHuaiwan,
      isHuaiwan: false,
      isBoss: true,
      phase: 1,
      phase1Elapsed: 0,
      huaiwanSlamCd: 3.4,
      huaiwanSlamPrep: 0,
      huaiwanSlamRun: 0,
      slamDirX: 0,
      slamDirY: 0,
      x: forcedX ?? this.player.x + Math.cos(ang) * dist,
      y: forcedY ?? this.player.y + Math.sin(ang) * dist,
      vx: 0,
      vy: 0,
      kbx: 0,
      kby: 0,
      r: bdef.r,
      drawH: bdef.drawH,
      hp,
      maxHp: hp,
      dmg,
      speed: bdef.speed * (1 + this.endlessCycle * 0.12),
      xp: bdef.xp,
      facing: -1,
      hitFlash: 0,
      slowTimer: 0,
      stunTimer: 0,
      skillTimer: bdef.isTwoFormHuaiwan ? 3.2 : 2.0,
      summonTimer: 7.5,
      dead: false,
    };
    this.enemies.push(boss);
    this.activeBosses.push(boss);
    sound.playBossWarn();
    if (!this.endlessMode && bdef.isMilestoneFinal) sound.startBgm("boss");
    this.shake = 9;
    this.cb.onToast?.(`⚠️ ${boss.name} 降临！`, bdef.quote, 5.2);
    if (bdef.isTwoFormHuaiwan) {
      this.addSpeechBubble(boss, "秦川：龙哥，我不会伤害你的……", "rgba(18, 30, 46, 0.94)", "#9be8ff", 4.2);
    }
    return boss;
  }

  transformToHuaiwan(b, instantSpawn = false) {
    if (b.isHuaiwan) return;
    b.phase = 2;
    b.isHuaiwan = true;
    b.name = b.p2Name || "淮晚 · 纯黑深渊镇压者";
    b.roastKey = "huaiwan";
    b.roastCd = 0.8;
    b.maxHp = Math.round(b.maxHp * (instantSpawn ? 1.55 : 1.48));
    b.hp = Math.round(b.maxHp * (instantSpawn ? 1.0 : 0.92));
    b.speed = Math.round(Math.max(158, b.speed * 1.65));
    b.dmg = Math.round(b.dmg * 1.75);
    b.r = 42;
    b.drawH = 144;
    b.slowTimer = 0;
    b.stunTimer = 0;
    b.huaiwanSlamCd = 1.6;
    b.skillTimer = 1.4;
    this.shake = 14;
    this.flashAlpha = 0.28;
    sound.playHuaiwanTransform();
    sound.startBgm("endless");
    this.spawnParticles(b.x, b.y - 36, "#180818", 14, 260);
    this.spawnParticles(b.x, b.y - 36, "#ff2a48", 12, 240);
    this.cb.onToast?.(
      "🌑 形态彻底黑化！！纯黑 Boss【淮晚】降临！！",
      b.p2Quote || "“骗你的。现在，我要把你彻底按在地上打！”",
      5.5
    );
    this.addSpeechBubble(b, "淮晚：骗你的。现在，我要把你按在地上打！", "rgba(10, 6, 14, 0.96)", "#ff2a48", 4.2);
  }

  spawnPropNearPlayer(dist) {
    const ang = Math.random() * Math.PI * 2;
    this.props.push({
      x: this.player.x + Math.cos(ang) * dist,
      y: this.player.y + Math.sin(ang) * dist,
      kind: Math.random() < 0.65 ? "newsstand" : "vending",
      r: 26,
      hp: 45 + Math.round(this.time * 0.35),
      hitFlash: 0,
    });
  }

  spawnObstacleNearPlayer(dist) {
    const ang = Math.random() * Math.PI * 2;
    const x = this.player.x + Math.cos(ang) * dist;
    const y = this.player.y + Math.sin(ang) * dist;
    if (distSq(x, y, this.player.x, this.player.y) < 160 * 160) return;
    this.obstacles.push({ x, y, kind: Math.random() < 0.5 ? "lamp" : "barricade", r: 18 });
  }

  // ==================== 玩家移动、护盾、随行龙小弟 ====================
  updatePlayer(dt) {
    const p = this.player;
    const st = this.getStats();
    p.maxHp = st.maxHp;
    p.animTime += dt;
    if (p.hitFlash > 0) p.hitFlash -= dt;
    if (p.invulnTimer > 0) p.invulnTimer -= dt;
    if (p.dashCd > 0) p.dashCd = Math.max(0, p.dashCd - dt);
    if (p.moodTimer > 0) {
      p.moodTimer -= dt;
      if (p.moodTimer <= 0) p.mood = p.hp < p.maxHp * 0.35 ? "panic" : "normal";
    } else if (p.hp < p.maxHp * 0.35) {
      p.mood = "panic";
    }

    if ((this.passives.mask || 0) >= 1) {
      p.shieldTimer += dt;
      if (p.shieldTimer >= 9) {
        p.shieldTimer = 0;
        p.shield = Math.min(60, Math.max(p.shield || 0, 12 + this.passives.mask * 4));
      }
    }

    if (p.hp < p.maxHp && !p.dead) {
      p.hp = Math.min(p.maxHp, p.hp + st.regen * dt);
    }

    // 虹夏一技能穿血直线附带的【3秒减速 + 流血】持续掉血结算！
    if (p.bleedSlowTimer > 0) p.bleedSlowTimer = Math.max(0, p.bleedSlowTimer - dt);
    if (p.bleedTimer > 0 && !p.dead) {
      p.bleedTimer = Math.max(0, p.bleedTimer - dt);
      p.bleedTick -= dt;
      if (p.bleedTick <= 0) {
        p.bleedTick = 0.5;
        const bleedDmg = Math.max(4, Math.round(p.maxHp * 0.035));
        p.hp = Math.max(0, p.hp - bleedDmg);
        this.spawnParticles(p.x, p.y - 22, "#ff1e3c", 4, 110);
        this.addFloatText(p.x, p.y - 58, `🩸 -${bleedDmg} 流血`, "#ff3b5c", false);
        if (p.hp <= 0) {
          this.handlePlayerDeath();
          return;
        }
      }
    }

    let mx = 0, my = 0;
    if (this.joyVec.active) {
      mx = this.joyVec.x; my = this.joyVec.y;
    } else {
      if (this.keys["KeyA"] || this.keys["ArrowLeft"]) mx -= 1;
      if (this.keys["KeyD"] || this.keys["ArrowRight"]) mx += 1;
      if (this.keys["KeyW"] || this.keys["ArrowUp"]) my -= 1;
      if (this.keys["KeyS"] || this.keys["ArrowDown"]) my += 1;
      const l = Math.hypot(mx, my);
      if (l > 1) { mx /= l; my /= l; }
    }

    if (p.dashTimer > 0) {
      p.dashTimer -= dt;
      p.vx = p.dashDirX * st.moveSpeed * 2.65;
      p.vy = p.dashDirY * st.moveSpeed * 2.65;
      p.moving = true;
      if (Math.abs(p.dashDirX) > 0.1) p.facing = p.dashDirX > 0 ? 1 : -1;
      if (Math.random() < 0.65) this.afterimages.push({ x: p.x, y: p.y, alpha: 0.45 });
    } else {
      p.vx = mx * st.moveSpeed;
      p.vy = my * st.moveSpeed;
      p.moving = Math.hypot(mx, my) > 0.08;
      if (Math.abs(mx) > 0.08) p.facing = mx > 0 ? 1 : -1;
    }

    p.x += p.vx * dt;
    p.y += p.vy * dt;

    // 骑乘龙哥二手电瓶车飙车碾压伤害 & 3大电驴融合组合技！
    if (this.ebikeTimer > 0 && !p.dead) {
      const cid = this.activeCombo?.id || "";
      this.ebikeRamCd -= dt;
      const trailCol = cid === "ice_ebike" ? "#9ce6ff" : cid === "thunder_ebike" ? "#72f0ff" : cid === "bomb_ebike" ? "#ff6884" : "#ffe066";
      if (Math.random() < 0.4) this.spawnParticles(p.x - p.facing * 18, p.y - 4, trailCol, 1, 95);
      if (this.ebikeRamCd <= 0) {
        this.ebikeRamCd = 0.16;
        const comboMult = cid === "ice_ebike" ? 2.8 : cid === "thunder_ebike" ? 2.0 : 1.0;
        const ramDmg = Math.round(92 * comboMult * st.dmgMult * (1 + p.level * 0.06));
        const wid = Object.keys(this.weapons)[0] || "blade";
        this.damageInCircle(p.x, p.y - 16, cid === "ice_ebike" ? 68 : 56, ramDmg, wid, 380, 0.22, (e) => {
          if (cid === "ice_ebike" && !e.isBoss) e.stunTimer = Math.max(e.stunTimer, 0.9);
        });
      }
      if (this.activeCombo) {
        this.activeCombo.tickCd -= dt;
        if (cid === "thunder_ebike" && this.activeCombo.tickCd <= 0) {
          this.activeCombo.tickCd = 0.35;
          const tgts = this.findNearestEnemies(p.x, p.y, 2);
          const wid = Object.keys(this.weapons)[0] || "blade";
          for (let i = 0; i < tgts.length; i++) {
            const t = tgts[i];
            if (this.lightnings.length < 8) {
              this.lightnings.push({ x: t.x, y: t.y, r: 26, life: 0.2, maxLife: 0.2, evolved: true });
            }
            this.damageInCircle(t.x, t.y, 68, Math.round(140 * st.dmgMult), wid, 90, 0);
          }
          if (tgts.length > 0) sound.playThunder();
        } else if (cid === "bomb_ebike" && this.activeCombo.tickCd <= 0 && this.lureBombs.length < 4) {
          this.activeCombo.tickCd = 1.6;
          this.lureBombs.push({ x: p.x - p.facing * 24, y: p.y, life: 2.2, maxLife: 2.2, pullR: 260, blastR: 145, mode: "normal" });
        }
      }
    }

    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const ob = this.obstacles[i];
      const dx = p.x - ob.x;
      const dy = p.y - ob.y;
      const minD = p.r + ob.r;
      const d2 = dx * dx + dy * dy;
      if (d2 > 1350 * 1350) { this.obstacles.splice(i, 1); continue; }
      if (d2 > 0.01 && d2 < minD * minD) {
        const d = Math.sqrt(d2);
        p.x = ob.x + (dx / d) * minD;
        p.y = ob.y + (dy / d) * minD;
      }
    }

    for (let i = this.npcs.length - 1; i >= 0; i--) {
      const npc = this.npcs[i];
      npc.life -= dt;
      npc.bob += dt * 4;
      if (npc.life <= 0) { this.npcs.splice(i, 1); continue; }
      const triggerR = npc.isJingsanDisguise ? 82 : 54;
      if (distSq(p.x, p.y, npc.x, npc.y) < triggerR * triggerR) {
        this.npcs.splice(i, 1);
        if (npc.isJingsanDisguise) {
          this.revealJingsanAmbush(npc);
        } else {
          this.triggerNpcInteraction();
        }
        return;
      }
    }

    for (let i = this.relics.length - 1; i >= 0; i--) {
      const rel = this.relics[i];
      rel.life -= dt;
      rel.bob += dt * 3.5;
      if (rel.life <= 0) { this.relics.splice(i, 1); continue; }
      if (distSq(p.x, p.y, rel.x, rel.y) < 56 * 56) {
        this.relics.splice(i, 1);
        this.triggerRelicInteraction(rel);
        return;
      }
    }
  }

  updateFollowers(dt) {
    const p = this.player;
    const st = this.getStats();
    this.followers.forEach((f, idx) => {
      f.ang += dt * 1.35;
      const orbitA = f.ang + (idx / Math.max(1, this.followers.length)) * Math.PI * 2;
      const tx = p.x + Math.cos(orbitA) * 58;
      const ty = p.y + Math.sin(orbitA) * 58;
      f.x += (tx - f.x) * Math.min(1, dt * 7);
      f.y += (ty - f.y) * Math.min(1, dt * 7);
      f.facing = tx >= f.x ? 1 : -1;

      for (const g of this.gems) {
        if (!g.magnetized && distSq(f.x, f.y, g.x, g.y) < 135 * 135) g.magnetized = true;
      }

      f.shootCd -= dt;
      if (f.shootCd <= 0 && this.enemies.length > 0) {
        f.shootCd = 1.1;
        const tgt = this.findNearestEnemies(f.x, f.y, 1)[0];
        if (tgt) {
          const ang = Math.atan2(tgt.y - f.y, tgt.x - f.x);
          this.projectiles.push({
            weaponId: "megaphone",
            kind: "phone",
            x: f.x,
            y: f.y - 16,
            vx: Math.cos(ang) * 460,
            vy: Math.sin(ang) * 460,
            r: 8,
            dmg: Math.round(20 * st.dmgMult * st.minionDmgMult * f.dmgBoost),
            pierce: 1,
            hitSet: new Set(),
            life: 1.4,
          });
        }
      }
    });
  }

  damagePlayer(rawDmg, isBullet = false) {
    const p = this.player;
    if (p.dead || p.invulnTimer > 0) return;
    const st = this._st || this.getStats();
    let dmg = Math.max(1, Math.round(rawDmg * (1 - st.dmgReduce) * (isBullet ? 1 - st.bulletDmgReduce : 1) * (st.takenMult || 1)));

    if (p.hp - dmg <= 0 && this.followers.length > 0) {
      this.followers.pop();
      p.hp = Math.round(p.maxHp * 0.4);
      p.invulnTimer = 2.0;
      this.shake = 12;
      sound.playBomb();
      this.addFloatText(p.x, p.y - 68, "🧢 龙小弟替你挡下了致命一击！", "#72f5b4", true);
      this.cb.onToast?.("🧢 龙小弟舍身替你挡刀！", "小跟班替你扛伤退场，龙哥侥幸保住一命！", 3.8);
      return;
    }

    if ((p.shield || 0) > 0) {
      const absorbed = Math.min(p.shield, dmg);
      p.shield -= absorbed;
      dmg -= absorbed;
      if (dmg <= 0) {
        p.invulnTimer = 0.25;
        this.addFloatText(p.x, p.y - 54, "装无辜抵消!", "#9ae0ff");
        return;
      }
    }

    p.hp = Math.max(0, p.hp - dmg);
    p.invulnTimer = 0.4 + st.invulnBonus;
    p.hitFlash = 0.18;
    this.shake = Math.max(this.shake, 7);
    sound.playHurt();
    this.setMood("hurt", 0.9);
    this.spawnParticles(p.x, p.y - 22, "#ff3b52", 9, 180);
    this.addFloatText(p.x, p.y - 54, `-${dmg}`, "#ff596a", true);

    if (p.hp <= 0) {
      this.handlePlayerDeath();
    }
  }

  handlePlayerDeath() {
    const p = this.player;
    // 局外【装死护盾复活】满级自带 1 次假死复活满血清弹！
    if (this.revivesLeft > 0) {
      this.revivesLeft--;
      p.hp = p.maxHp;
      p.shield = Math.max(p.shield || 0, 35);
      p.invulnTimer = 2.6;
      p.bleedTimer = 0;
      p.bleedSlowTimer = 0;
      this.enemyProjs = this.enemyProjs.filter((ep) => ep.abyssBullet);
      this.forEachEnemyInRadius(p.x, p.y, 260, (e) => {
        if (!e.isBoss) {
          const ang = Math.atan2(e.y - p.y, e.x - p.x);
          e.kbx = Math.cos(ang) * 420;
          e.kby = Math.sin(ang) * 420;
        }
      });
      this.shake = 12;
      this.flashAlpha = 0.25;
      sound.playChestOpen(true);
      this.addFloatText(p.x, p.y - 68, "💀 假装退网复活！满血清弹！", "#ffe066", true);
      this.cb.onToast?.("✨ 触发局外天赋【假装退网复活】！", "清空周围弹幕并震飞追兵，满血满状态再战！", 4.4);
      return;
    }
    p.dead = true;
    p.mood = "defeated";
    this.running = false;
    sound.playDeath();
    const ending = this.resolveEnding(false);
    this.cb.onGameOver?.(this.getRunSummary(false, ending));
  }

  // 百分比最大血量重伤（虹夏二技能远距离斩击：精确削去血量上限 20%！翻滚无敌帧可闪避）
  damagePlayerPercent(ratio, label = "重斩") {
    const p = this.player;
    if (p.dead || p.dashTimer > 0) return false;
    const dmg = Math.max(1, Math.round(p.maxHp * ratio));
    if (p.hp - dmg <= 0 && this.followers.length > 0) {
      this.followers.pop();
      p.hp = Math.round(p.maxHp * 0.4);
      p.invulnTimer = 1.6;
      this.shake = 10;
      sound.playBomb();
      this.addFloatText(p.x, p.y - 68, "🧢 龙小弟替你挡下了 20% 斩击！", "#72f5b4", true);
      return true;
    }
    p.hp = Math.max(0, p.hp - dmg);
    p.invulnTimer = Math.max(p.invulnTimer, 0.35);
    p.hitFlash = 0.22;
    this.shake = Math.max(this.shake, 9);
    sound.playHurt();
    this.setMood("hurt", 1.1);
    this.spawnParticles(p.x, p.y - 22, "#ff1e3c", 10, 200);
    this.addFloatText(p.x, p.y - 60, `💥 ${label} -${dmg} (20%上限!)`, "#ff3b52", true);
    if (p.hp <= 0) this.handlePlayerDeath();
    return true;
  }

  // ==================== 战斗命中与掉落（空间网格加速 + 机制怪结算） ====================
  spawnSlash(x, y, a0, a1, r, dmg, weaponId, evolved) {
    if (this.slashes.length < 10) {
      this.slashes.push({ x, y, a0, a1, r, evolved, life: 0.16, maxLife: 0.16 });
    }
    let hitAny = 0;
    this.forEachEnemyInRadius(x, y, r + 48, (e) => {
      if (distSq(x, y, e.x, e.y - 18) <= (r + e.r) * (r + e.r)) {
        if (!evolved) {
          const ang = Math.atan2(e.y - 18 - y, e.x - x);
          const mid = (a0 + a1) / 2;
          let diff = ang - mid;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          if (Math.abs(diff) > (a1 - a0) / 2 + 0.35) return;
        }
        this.hitEnemy(e, dmg, weaponId, evolved ? 185 : 155);
        hitAny++;
      }
    });
    this.hitPropsInCircle(x, y, r, dmg);
    if (evolved && hitAny > 0) {
      const heal = Math.min(4, Math.ceil(hitAny * 0.55));
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + heal);
    }
  }

  damageInCircle(x, y, r, dmg, weaponId, kb = 100, perEnemyCd = 0, onHitFn = null) {
    this.forEachEnemyInRadius(x, y, r + 48, (e) => {
      const rad = r + e.r;
      if (distSq(x, y, e.x, e.y - 14) <= rad * rad) {
        if (perEnemyCd > 0) {
          const key = `_cd_${weaponId}`;
          if ((e[key] || 0) > this.time) return;
          e[key] = this.time + perEnemyCd;
        }
        this.hitEnemy(e, dmg, weaponId, kb);
        if (onHitFn && !e.dead) onHitFn(e);
      }
    });
    this.hitPropsInCircle(x, y, r, dmg);
  }

  hitPropsInCircle(x, y, r, dmg) {
    for (let i = this.props.length - 1; i >= 0; i--) {
      const pr = this.props[i];
      if (distSq(x, y, pr.x, pr.y) <= (r + pr.r) * (r + pr.r)) {
        pr.hp -= dmg;
        pr.hitFlash = 0.12;
        if (pr.hp <= 0) {
          this.breakProp(pr);
          this.props.splice(i, 1);
        }
      }
    }
  }

  breakProp(pr) {
    this.spawnParticles(pr.x, pr.y - 16, "#ffd270", 10, 190);
    const roll = Math.random();
    let kind = "coffee";
    if (roll < 0.14) kind = "ebike";
    else if (roll < 0.23) kind = "superbattery";
    else if (roll < 0.31) kind = "timestop";
    else if (roll < 0.39) kind = "fakepacket";
    else if (roll < 0.58) kind = "coffee";
    else if (roll < 0.74) kind = "magnet";
    else if (roll < 0.86) kind = "bomb";
    else if (roll < 0.94) kind = "bag";
    else kind = "snack";
    this.pickups.push({ x: pr.x, y: pr.y, kind, bob: Math.random() * 6 });
  }

  hitEnemy(e, dmg, weaponId, kb = 120, forceCrit = false, ignoreReflect = false) {
    if (e.dead) return;
    const st = this._st || this.getStats();
    const crit = forceCrit || Math.random() < st.critChance;
    let finalDmg = crit ? Math.round(dmg * st.critMult) : dmg;

    if (e.isBoss || e.isElite || e.mechanic) {
      finalDmg = Math.round(finalDmg * (st.antiToughMult || 1));
    }

    // 机制怪：录屏反伤取证员开启反伤盾时减伤 30% 并反弹棱镜弹幕！
    if (e.mechanic === "reflector" && e.reflectActive && !ignoreReflect) {
      finalDmg = Math.max(1, Math.round(finalDmg * 0.7));
      if ((e.reflectShootCd || 0) <= 0) {
        e.reflectShootCd = 0.65;
        const ang = Math.atan2(this.player.y - e.y, this.player.x - e.x);
        this.pushEnemyProj({
          x: e.x, y: e.y - 22,
          vx: Math.cos(ang) * 265, vy: Math.sin(ang) * 265,
          r: 8.5, dmg: Math.round(e.dmg * 0.8),
          kind: "mirror", sprite: "proj_mirror", life: 2.4,
        });
      }
    }

    // 机制怪：禁闭官结界内的怪物获得 15% 铁证减伤
    if (this.wardenZones.length > 0 && !e.isBoss) {
      for (let i = 0; i < this.wardenZones.length; i++) {
        const wz = this.wardenZones[i];
        if (distSq(e.x, e.y, wz.x, wz.y) <= wz.r * wz.r) {
          finalDmg = Math.max(1, Math.round(finalDmg * 0.85));
          break;
        }
      }
    }

    if (e.shieldFront && !forceCrit) {
      const fromDir = Math.sign(this.player.x - e.x) || 1;
      if (fromDir === e.facing) finalDmg = Math.max(1, Math.round(finalDmg * 0.52));
    }

    e.hp -= finalDmg;
    e.hitFlash = 0.09;
    this.damageByWeapon[weaponId] = (this.damageByWeapon[weaponId] || 0) + finalDmg;
    sound.playHit();

    if (!e.isBoss && kb > 0) {
      const kbFactor = e.namedElite ? 0.1 : e.mechanic ? 0.28 : e.isElite ? (this.endlessModifiers.includes("armor") ? 0.12 : 0.22) : 1;
      const ang = Math.atan2(e.y - this.player.y, e.x - this.player.x);
      e.kbx = Math.cos(ang) * kb * kbFactor;
      e.kby = Math.sin(ang) * kb * kbFactor;
    }

    if (crit || e.isBoss || e.namedElite || (this.floatTexts.length < 14 && Math.random() < 0.2)) {
      this.addFloatText(e.x, e.y - e.drawH * 0.7, crit ? `${finalDmg}!` : `${finalDmg}`, crit ? "#ffe066" : "#fff2dc", crit && (e.isBoss || finalDmg >= 120));
    }

    if (e.hp <= 0) this.killEnemy(e);
  }

  killEnemy(e) {
    if (e.dead) return;
    e.dead = true;
    this.player.kills++;
    this.spawnParticles(e.x, e.y - 18, e.isHuaiwan ? "#ff2a48" : e.isBoss ? "#ffe066" : e.namedElite ? e.tagColor : e.mechanic ? "#72f0ff" : "#ff4d61", e.isBoss ? 12 : 4, e.isBoss ? 240 : 140);

    // 机制怪：深科大404故障校友死后分裂成 2 只高速故障分身！
    if (e.mechanic === "splitter" && !e.isClone && this.enemies.length < 98) {
      for (let i = 0; i < 2; i++) {
        const a = Math.random() * Math.PI * 2;
        this.spawnEnemy("mech_splitter", e.x + Math.cos(a) * 26, e.y + Math.sin(a) * 26, 1.0, false, true);
      }
    }

    if (e.isBoss) {
      this.activeBosses = this.activeBosses.filter((b) => b !== e && !b.dead);
      this.shake = 10;
      if (e.isSzustBoss) {
        this.szustBranch = false;
        this.szustCompleted = true;
        this.paused = true;
        this.clearInput();
        this.flashAlpha = 0.28;
        sound.playChestOpen(true);
        this.cb.onMilestoneChoice?.(this.getRunSummary(true), this.endlessCycle, "szust_clear");
      } else if ((e.isMilestoneFinal && !this.endlessMode) || (this.endlessMode && this.endlessDualSpawnedForCycle && this.activeBosses.length === 0)) {
        this.endlessDualSpawnedForCycle = false;
        this.paused = true;
        this.clearInput();
        this.flashAlpha = 0.28;
        sound.playChestOpen(true);
        this.cb.onMilestoneChoice?.(this.getRunSummary(true), this.endlessCycle, this.endlessMode ? "endless_clear" : "stage3_clear");
      } else {
        this.pickups.push({ x: e.x, y: e.y, kind: "chest", bob: 0 });
        this.cb.onToast?.(`🏆 击败 ${e.name}！`, "掉落【黄金清算宝箱】！快去捡起进化超武！", 4.2);
        this.triggerPlayerShamelessQuote();
      }
    } else {
      const tier = e.xp >= 38 ? 2 : e.xp >= 20 ? 1 : 0;
      this.gems.push({ x: e.x, y: e.y, xp: e.xp, tier, magnetized: false });
      if (e.namedElite) {
        this.pickups.push({ x: e.x, y: e.y, kind: Math.random() < 0.55 ? "chest" : "coffee", bob: 0 });
        this.cb.onToast?.(`💥 击退了 ${e.label}！`, "掉落高阶战利品！但另一波群友正在赶来！", 3.6);
      } else if ((e.isElite || e.mechanic) && Math.random() < 0.28) {
        this.pickups.push({ x: e.x + 16, y: e.y, kind: Math.random() < 0.45 ? "coffee" : "bag", bob: 0 });
      }
      // 吸血鬼幸存者经典优化：超过 90 枚经验钞票时自动把最旧未吸取的合并为高价值红钞票，杜绝后期满地掉帧！
      if (this.gems.length > 90) {
        const oldest = this.gems.shift();
        const mergeTarget = this.gems[0];
        if (mergeTarget) {
          mergeTarget.xp += oldest.xp;
          mergeTarget.tier = 2;
        }
      }
    }
  }

  findVisibleEnemies(x, y, halfW, halfH) {
    const out = [];
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.dead && Math.abs(e.x - x) < halfW && Math.abs(e.y - y) < halfH) out.push(e);
    }
    return out;
  }

  findHighPriorityEnemies(x, y, range, limit) {
    const r2 = range * range;
    const cands = [];
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.dead && distSq(x, y, e.x, e.y) < r2) cands.push(e);
    }
    cands.sort((a, b) => {
      const pa = a.isBoss ? 1e9 : a.namedElite ? 5e8 : a.mechanic ? 1e8 + a.hp : a.isElite ? 1e7 + a.hp : a.hp;
      const pb = b.isBoss ? 1e9 : b.namedElite ? 5e8 : b.mechanic ? 1e8 + b.hp : b.isElite ? 1e7 + b.hp : b.hp;
      return pb - pa;
    });
    return cands.slice(0, limit);
  }

  findNearestEnemies(x, y, limit = 1, preferRangedOrElite = false) {
    const cands = [];
    const maxR2 = 640 * 640;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.dead) continue;
      const d2 = distSq(x, y, e.x, e.y);
      if (d2 < maxR2) cands.push(e);
    }
    cands.sort((a, b) => {
      if (preferRangedOrElite) {
        const pa = a.isBoss ? 4 : a.namedElite ? 3 : a.mechanic ? 2.5 : a.ranged ? 2 : a.isElite ? 1 : 0;
        const pb = b.isBoss ? 4 : b.namedElite ? 3 : b.mechanic ? 2.5 : b.ranged ? 2 : b.isElite ? 1 : 0;
        if (pa !== pb) return pb - pa;
      }
      return distSq(x, y, a.x, a.y) - distSq(x, y, b.x, b.y);
    });
    return cands.slice(0, limit);
  }

  // ==================== 敌人 + Sakura/波兰 & 漫展弹幕 AI（精简弹数提升弹速与伤害！） ====================
  fireEnemyBulletPattern(e, dx, dy, d) {
    const barrage = this.endlessModifiers.includes("barrage") || this.time > 210;
    const baseA = Math.atan2(dy, dx);
    const pat = e.bulletPattern || "fan3";
    const spr = e.projSprite || "proj_alert";
    const spdBoost = barrage ? 1.2 : 1;
    const dmgBoost = barrage ? 1.25 : 1;

    if (pat === "sakura_burst") {
      const n = barrage ? 5 : 4;
      for (let i = 0; i < n; i++) {
        const a = baseA + (i - (n - 1) / 2) * 0.18;
        const spd = 285 * spdBoost;
        this.pushEnemyProj({ x: e.x, y: e.y - 28, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, r: 9, dmg: Math.round(e.dmg * dmgBoost), kind: "sakura", sprite: "proj_sakura", eliteBullet: true, life: 2.8 });
      }
    } else if (pat === "poland_ring") {
      const n = barrage ? 8 : 6;
      for (let i = 0; i < n; i++) {
        const a = baseA + (i / n) * Math.PI * 2;
        const spd = 250 * spdBoost;
        this.pushEnemyProj({ x: e.x, y: e.y - 28, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, r: 9, dmg: Math.round(e.dmg * dmgBoost), kind: "alert", sprite: "proj_alert", eliteBullet: true, life: 2.9 });
      }
    } else if (pat === "flash_fan") {
      const n = 3;
      for (let i = 0; i < n; i++) {
        const a = baseA + (i - 1) * 0.22;
        const spd = 265 * spdBoost;
        this.pushEnemyProj({ x: e.x, y: e.y - 22, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, r: 8, dmg: Math.round(e.dmg * dmgBoost), kind: "flash", sprite: "proj_flash", life: 2.6 });
      }
    } else if (pat === "star_spiral") {
      const n = 4;
      e.spiralPhase = (e.spiralPhase || 0) + 0.52;
      for (let i = 0; i < n; i++) {
        const a = e.spiralPhase + (i / n) * Math.PI * 2;
        const spd = 225 * spdBoost;
        this.pushEnemyProj({ x: e.x, y: e.y - 22, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, r: 8, dmg: Math.round(e.dmg * dmgBoost), kind: "star", sprite: "proj_star", life: 2.7 });
      }
    } else if (pat === "cross4") {
      const n = 4;
      for (let i = 0; i < n; i++) {
        const a = baseA + (i / n) * Math.PI * 2;
        const spd = 235 * spdBoost;
        this.pushEnemyProj({ x: e.x, y: e.y - 22, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, r: 8.5, dmg: Math.round(e.dmg * dmgBoost), kind: "alert", sprite: "proj_alert", life: 2.7 });
      }
    } else if (pat === "lunchbox3") {
      // MJ 胖子蜘蛛侠：抛出 3 盒「78元不烧心盒饭」扇形弹幕！
      for (let i = 0; i < 3; i++) {
        const a = baseA + (i - 1) * 0.24;
        const spd = 235 * spdBoost;
        this.pushEnemyProj({ x: e.x, y: e.y - 22, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, r: 8.5, dmg: Math.round(e.dmg * dmgBoost), kind: "flash", sprite: "proj_flash", life: 2.6 });
      }
    } else {
      const shots = barrage || e.isElite ? 2 : 1;
      for (let i = 0; i < shots; i++) {
        const a = baseA + (i - (shots - 1) / 2) * 0.22;
        const spd = 245 * spdBoost;
        this.pushEnemyProj({ x: e.x, y: e.y - 20, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, r: 7.5, dmg: Math.round(e.dmg * dmgBoost), kind: "brick", sprite: spr, life: 2.5 });
      }
    }
  }

  updateEnemies(dt) {
    const p = this.player;
    this.vampireTethers.length = 0;
    let slowMult = 1.0;

    // 禁闭官红紫结界对龙哥的移速压制
    for (let i = 0; i < this.wardenZones.length; i++) {
      const wz = this.wardenZones[i];
      if (distSq(p.x, p.y, wz.x, wz.y) <= wz.r * wz.r) slowMult = Math.min(slowMult, 0.74);
    }

    const cell = 96;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.dead) continue;
      if (e.hitFlash > 0) e.hitFlash -= dt;
      if (e.slowTimer > 0) e.slowTimer -= dt;
      if (e.reflectShootCd > 0) e.reflectShootCd -= dt;
      if (e.stunTimer > 0 && !e.isHuaiwan) {
        e.stunTimer -= dt;
        e.x += e.kbx * dt;
        e.y += e.kby * dt;
        e.kbx *= Math.pow(0.01, dt);
        e.kby *= Math.pow(0.01, dt);
        continue;
      }

      // 撤回控评时停遥控器生效期间：非 Boss 怪完全静止冻结！
      if (this.timeStopTimer > 0 && !e.isBoss) {
        e.x += e.kbx * dt;
        e.y += e.kby * dt;
        e.kbx *= Math.pow(0.01, dt);
        e.kby *= Math.pow(0.01, dt);
        continue;
      }

      // 假红包诱饵嘲讽：周围 340px 内的非 Boss 怪优先冲向假红包抢钱！
      let targetX = p.x;
      let targetY = p.y;
      if (!e.isBoss && this.lureBombs.length > 0) {
        for (let lbIdx = 0; lbIdx < this.lureBombs.length; lbIdx++) {
          const lb = this.lureBombs[lbIdx];
          if (distSq(e.x, e.y, lb.x, lb.y) < lb.pullR * lb.pullR) {
            targetX = lb.x;
            targetY = lb.y;
            break;
          }
        }
      }

      const dx = targetX - e.x;
      const dy = targetY - e.y;
      const d = Math.hypot(dx, dy) || 1;
      const distToPlayer = targetX === p.x && targetY === p.y ? d : Math.hypot(p.x - e.x, p.y - e.y) || 1;

      if (!e.isBoss && !e.namedElite && d > Math.max(this.viewW, this.viewH) * 0.92 + 240) {
        const ang = Math.atan2(p.vy, p.vx) + (Math.random() - 0.5) * 1.9;
        const rd = Math.max(this.viewW, this.viewH) * 0.54 + 55;
        e.x = p.x + Math.cos(ang) * rd;
        e.y = p.y + Math.sin(ang) * rd;
        continue;
      }

      // 靠近骂龙气泡触发（Sakura / 波兰 / 景三 / 秦川 / 淮晚 / 打假官 / 漫展小伙伴！）
      if (e.roastKey && d < 390) {
        e.roastCd -= dt;
        if (e.roastCd <= 0 && (e.isBoss || this.time - this._lastRoastAt > 2.6)) {
          this._lastRoastAt = this.time;
          e.roastCd = e.isHuaiwan ? 5.0 : e.isBoss ? 6.5 : e.namedElite ? 5.8 : 9.5;
          const lines = ENEMY_ROAST_LINES[e.roastKey];
          if (lines && lines.length > 0) {
            const txt = lines[Math.floor(Math.random() * lines.length)];
            const border = e.isHuaiwan ? "#ff2a48" : e.id === "boss_qinchuan" ? "#9be8ff" : e.id === "boss_jingsan" ? "#ff72a8" : e.kind === "sakura" ? "#ff8cc6" : "#7ce0ff";
            this.addSpeechBubble(e, txt, e.isHuaiwan ? "rgba(10, 6, 14, 0.96)" : "rgba(24, 14, 28, 0.92)", border, 2.8);
          }
        }
      }

      // 4 大后期机制怪专属 AI 逻辑（平衡数值，保证可击杀不卡壳！）
      if (e.mechanic === "reflector") {
        e.reflectTimer -= dt;
        if (e.reflectTimer <= 0) {
          e.reflectActive = !e.reflectActive;
          e.reflectTimer = e.reflectActive ? 2.0 : 5.0;
        }
      } else if (e.mechanic === "vampire" && d < 235) {
        this.vampireTethers.push({ x1: e.x, y1: e.y - 24, x2: p.x, y2: p.y - 20 });
        slowMult = Math.min(slowMult, 0.86);
        e.vampireHealCd -= dt;
        if (e.vampireHealCd <= 0) {
          e.vampireHealCd = 2.0;
          this.forEachEnemyInRadius(e.x, e.y, 120, (ally) => {
            if (!ally.isBoss && (ally._lastHealedAt || 0) + 1.5 < this.time) {
              ally._lastHealedAt = this.time;
              ally.hp = Math.min(ally.maxHp, ally.hp + Math.round(ally.maxHp * 0.025));
            }
          });
        }
      } else if (e.mechanic === "warden" && d < 310) {
        e.wardenCd -= dt;
        if (e.wardenCd <= 0 && this.wardenZones.length < 4) {
          e.wardenCd = 5.6;
          this.wardenZones.push({
            x: p.x + p.vx * 0.35,
            y: p.y + p.vy * 0.35,
            r: 72,
            life: 3.6,
            maxLife: 3.6,
          });
        }
      } else if (e.mechanic === "naiwa" && d < 280) {
        // 抽象奶蛙：周期捧腹狂笑释放精神狂笑波！
        e.naiwaLaughCd -= dt;
        if (e.naiwaLaughCd <= 0) {
          e.naiwaLaughCd = 5.2;
          if (this.flashRings.length < 6) {
            this.flashRings.push({ x: e.x, y: e.y - 16, r: 78, evolved: true, life: 0.3, maxLife: 0.3 });
          }
          if (d < 92) this.damagePlayer(Math.round(e.dmg * 0.85));
          if (this.time - this._lastRoastAt > 2.2) {
            this._lastRoastAt = this.time;
            this.addSpeechBubble(e, "奶蛙：哟齁齁齁！", "rgba(44, 38, 12, 0.94)", "#ffe066", 2.2);
          }
        }
      } else if (e.mechanic === "thanos") {
        // 紫薯精灭霸：高举无限手套打响指（公平随机消灭周围一半小怪变经验，但龙哥在圈内也会吃重伤！）
        if (e.thanosSnapPrep > 0) {
          e.thanosSnapPrep -= dt;
          if (e.thanosSnapPrep <= 0) {
            sound.playSnap();
            this.shake = Math.max(this.shake, 8);
            this.thanosSnapRings.push({ x: e.x, y: e.y - 20, r: 220, life: 0.38, maxLife: 0.38 });
            const baseA = Math.atan2(dy, dx);
            for (let k = 0; k < 6; k++) {
              const a = baseA + (k / 6) * Math.PI * 2;
              this.pushEnemyProj({
                x: e.x, y: e.y - 26,
                vx: Math.cos(a) * 265, vy: Math.sin(a) * 265,
                r: 9, dmg: e.dmg, kind: "star", sprite: "proj_star", eliteBullet: true, life: 2.8,
              });
            }
            if (distToPlayer <= 220 && p.dashTimer <= 0) {
              this.damagePlayer(Math.round(e.dmg * 1.25), true);
            }
            // 绝对公平响指：随机消灭周围 260px 内一半普通非 Boss 小怪，直接爆经验钞票！
            let snappedCount = 0;
            this.forEachEnemyInRadius(e.x, e.y, 260, (m) => {
              if (m !== e && !m.isBoss && !m.namedElite && Math.random() < 0.5) {
                snappedCount++;
                this.killEnemy(m);
              }
            });
            this.addSpeechBubble(e, snappedCount > 0 ? `紫薯精灭霸：响指！公平消灭 ${snappedCount} 只怪！` : "紫薯精灭霸：吃我一个响指！", "rgba(32, 12, 48, 0.95)", "#c878ff", 2.8);
          }
          continue;
        }
        e.thanosSnapCd -= dt;
        if (e.thanosSnapCd <= 0 && distToPlayer < 360) {
          e.thanosSnapCd = 7.5;
          e.thanosSnapPrep = 1.4;
          continue;
        }
      }

      // 纯黑 Boss【淮晚】专属技能：按地镇压暗黑扑杀！
      if (e.isHuaiwan) {
        if (e.huaiwanSlamPrep > 0) {
          e.huaiwanSlamPrep -= dt;
          e.facing = dx >= 0 ? 1 : -1;
          if (e.huaiwanSlamPrep <= 0) e.huaiwanSlamRun = 0.38;
          continue;
        }
        if (e.huaiwanSlamRun > 0) {
          e.huaiwanSlamRun -= dt;
          e.x += e.slamDirX * e.speed * 3.05 * dt;
          e.y += e.slamDirY * e.speed * 3.05 * dt;
          if (distSq(e.x, e.y, p.x, p.y) < (e.r + p.r + 4) ** 2) {
            this.damagePlayer(Math.round(e.dmg * 1.25));
          }
          if (e.huaiwanSlamRun <= 0) {
            // 落地按地重击震荡：8发暗黑湮灭环弹！
            this.shake = 10;
            sound.playBomb();
            const baseA = Math.atan2(p.y - e.y, p.x - e.x);
            for (let k = 0; k < 8; k++) {
              const a = baseA + (k / 8) * Math.PI * 2;
              this.pushEnemyProj({
                x: e.x, y: e.y - 24,
                vx: Math.cos(a) * 290, vy: Math.sin(a) * 290,
                r: 10.5, dmg: e.dmg,
                kind: "dark", sprite: "proj_dark", eliteBullet: true, abyssBullet: true, life: 3.0,
              });
            }
          }
          continue;
        }
        e.huaiwanSlamCd -= dt;
        if (e.huaiwanSlamCd <= 0 && d < 420 && d > 80) {
          e.huaiwanSlamCd = Math.max(2.6, 4.2 - this.endlessCycle * 0.35);
          e.huaiwanSlamPrep = 0.52;
          e.slamDirX = dx / d;
          e.slamDirY = dy / d;
          continue;
        }
      }

      if (e.charger && !e.isBoss) {
        if (e.chargePrep > 0) {
          e.chargePrep -= dt;
          if (e.chargePrep <= 0) e.chargeRun = 0.4;
          continue;
        }
        if (e.chargeRun > 0) {
          e.chargeRun -= dt;
          e.x += e.chargeDirX * e.speed * 2.65 * dt;
          e.y += e.chargeDirY * e.speed * 2.65 * dt;
          if (distSq(e.x, e.y, p.x, p.y) < (e.r + p.r - 2) ** 2) this.damagePlayer(e.dmg);
          continue;
        }
        e.chargeCd -= dt;
        if (e.chargeCd <= 0 && d < 320 && d > 95) {
          e.chargeCd = e.namedElite ? 4.4 : 5.2 + Math.random() * 2.0;
          e.chargePrep = 0.45;
          e.chargeDirX = dx / d;
          e.chargeDirY = dy / d;
          continue;
        }
      }

      const spd = e.speed * (e.slowTimer > 0 && !e.isHuaiwan ? 0.54 : 1) * (this.timeStopTimer > 0 && e.isBoss ? 0.45 : 1);
      const approachMult = (e.ranged && !e.namedElite && d < 210) ? 0.42 : 1;
      e.vx = (dx / d) * spd * approachMult + e.kbx;
      e.vy = (dy / d) * spd * approachMult + e.kby;
      e.kbx *= Math.pow(0.01, dt);
      e.kby *= Math.pow(0.01, dt);
      e.facing = dx >= 0 ? 1 : -1;

      const gx = Math.floor(e.x / cell);
      const gy = Math.floor(e.y / cell);
      let pushX = 0, pushY = 0;
      for (let ox = -1; ox <= 1; ox++) {
        const hx = (gx + ox + 32768) << 16;
        for (let oy = -1; oy <= 1; oy++) {
          const bucket = this._enemyGrid.get(hx | ((gy + oy + 32768) & 0xffff));
          if (!bucket || bucket.length === 0) continue;
          for (let j = 0; j < bucket.length; j++) {
            const other = bucket[j];
            if (other === e || other.dead) continue;
            const sdx = e.x - other.x;
            const sdy = e.y - other.y;
            const minD = e.r + other.r;
            const d2 = sdx * sdx + sdy * sdy;
            if (d2 > 0.01 && d2 < minD * minD) {
              const dist = Math.sqrt(d2);
              const f = (minD - dist) * 4.2;
              pushX += (sdx / dist) * f;
              pushY += (sdy / dist) * f;
            }
          }
        }
      }

      e.x += (e.vx + pushX) * dt;
      e.y += (e.vy + pushY) * dt;

      if (e.ranged && d < 450 && d > 70) {
        e.shootCd -= dt;
        if (e.shootCd <= 0 && this.enemyProjs.length < 85) {
          const barrage = this.endlessModifiers.includes("barrage");
          e.shootCd = e.namedElite ? (barrage ? 2.0 : 2.5) : (barrage ? 2.4 : 3.2);
          this.fireEnemyBulletPattern(e, dx, dy, d);
        }
      }

      if (e.isBoss) this.tickBossSkills(e, dx, dy, d, dt);

      if (distToPlayer < e.r + p.r - 3) {
        this.damagePlayer(e.dmg);
      }
    }

    this.playerSlowFactor = slowMult;
    compactInPlace(this.enemies, (e) => !e.dead);
  }

  tickBossSkills(b, dx, dy, d, dt) {
    // 新 Boss【虹夏】专属双技能系统：
    // 一技能：蓄力 3.0 秒（红色虚线标注路径）→ 射出穿血直线（命中附带 3 秒减速 + 流血）
    // 二技能：长方形预警区 → 远距离斩击（命中直接造成血量上限 20% 伤害！）
    if (b.isHongxia) {
      if (b.phase === 1 && b.hp <= b.maxHp * 0.55) {
        b.phase = 2;
        b.speed *= 1.15;
        this.shake = 9;
        sound.playBossWarn();
        this.spawnParticles(b.x, b.y - 30, "#ff3b5c", 14, 240);
        this.cb.onToast?.("🔥 Boss【虹夏】二阶段猩红觉醒！", "穿血直线蓄力与 20% 远距离斩击频率全面加快！", 4.2);
        this.addSpeechBubble(b, "虹夏：动真格了——看紧红色虚线和长方形斩击区！", "rgba(44, 10, 22, 0.95)", "#ff3b5c", 3.4);
      }
      b.hongxiaSkillCd -= dt;
      if (b.hongxiaSkillCd <= 0) {
        const useSkill1 = b.hongxiaSkillIdx % 2 === 0;
        b.hongxiaSkillIdx++;
        const ang = Math.atan2(dy, dx);
        if (useSkill1) {
          // 一技能：蓄力 3.0 秒 + 红色虚线预警 → 穿血直线攻击（附带 3 秒减速 + 流血）
          this.hongxiaLasers.push({
            owner: b,
            x: b.x,
            y: b.y - 26,
            ang,
            len: 780,
            charge: 3.0,
            maxCharge: 3.0,
            active: 0.28,
            hit: false,
            dmg: Math.round(b.dmg * 1.15),
          });
          this.addSpeechBubble(b, "虹夏：蓄力3秒——穿血直线瞄准中！(注意红虚线)", "rgba(44, 10, 22, 0.94)", "#ff2a48", 3.0);
          b.hongxiaSkillCd = b.phase === 2 ? 4.8 : 5.8;
        } else {
          // 二技能：长方形预警 → 远距离斩击（被斩到造成血量上限 20% 伤害！）
          this.hongxiaSlashes.push({
            owner: b,
            x: b.x,
            y: b.y - 20,
            ang,
            len: 460,
            halfW: 44,
            warn: b.phase === 2 ? 1.1 : 1.28,
            maxWarn: b.phase === 2 ? 1.1 : 1.28,
            active: 0.24,
            hit: false,
          });
          sound.playBossWarn();
          this.addSpeechBubble(b, "虹夏：远距离猩红斩击！(避开长方形预警)", "rgba(44, 10, 22, 0.94)", "#ff6b6b", 2.4);
          b.hongxiaSkillCd = b.phase === 2 ? 3.8 : 4.8;
        }
      }
      return;
    }

    // 双形态 Boss：秦川(温柔形态) → 淮晚(纯黑终极形态)！
    if (b.isTwoFormHuaiwan && b.phase === 1) {
      b.phase1Elapsed = (b.phase1Elapsed || 0) + dt;
      if (b.hp <= b.maxHp * 0.65 || b.phase1Elapsed >= 13.5) {
        this.transformToHuaiwan(b, false);
        return;
      }
    } else if (b.phase === 1 && b.hp <= b.maxHp * 0.55) {
      b.phase = 2;
      b.speed *= 1.18;
      this.shake = 9;
      sound.playBossWarn();
      this.spawnParticles(b.x, b.y - 30, "#ffe066", 14, 240);
      if (b.id === "boss3") {
        this.cb.onToast?.("漫展反诈总督察·二阶段揭面！", "“全网网友与漫展同好全员合围！扒掉水手服假女装画皮！”", 4.5);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const k = i % 3 === 0 ? "mech_reflector" : i % 3 === 1 ? "bestie" : "guard";
          this.spawnEnemy(k, this.player.x + Math.cos(a) * 320, this.player.y + Math.sin(a) * 320, 0.95, i % 3 === 0);
        }
      } else if (b.id === "boss_jingsan") {
        this.cb.onToast?.("女 Boss【景三】暴走二阶段！", "“别想再装无辜逃跑了龙哥——吃我全速识破连斩！”", 4.0);
        this.addSpeechBubble(b, "景三：别装女孩子骗人了，吃我二阶段连斩！", "rgba(44, 12, 32, 0.95)", "#ff72a8", 3.4);
      } else {
        this.cb.onToast?.(`${b.name} 暴走二阶段！`, "攻速、伤害与移速全面狂暴！", 3.5);
      }
    }

    b.skillTimer -= dt;
    if (b.skillTimer <= 0) {
      // 秦川一阶段温柔试探；淮晚二阶段与终局 Boss 高速高伤精准弹幕（不靠垃圾弹海卡顿！）
      b.skillTimer = b.isHuaiwan ? 1.75 : b.id === "boss_qinchuan" ? 3.8 : b.phase === 2 ? 2.15 : 2.95;
      const n = b.isHuaiwan ? 12 : b.id === "boss_qinchuan" ? 4 : b.id === "boss5" ? 12 : b.id === "boss4" || b.id === "boss_szust" ? 10 : b.id === "boss_jingsan" ? (b.phase === 2 ? 9 : 6) : b.id === "boss3" ? (b.phase === 2 ? 10 : 7) : 6;
      const baseA = Math.atan2(dy, dx);
      for (let i = 0; i < n; i++) {
        const a = (b.id === "boss1" || b.id === "boss_jingsan") ? baseA + (i - (n - 1) / 2) * 0.2 : (i / n) * Math.PI * 2 + baseA;
        const spd = b.isHuaiwan ? 325 : b.id === "boss_qinchuan" ? 185 : b.id === "boss4" || b.id === "boss5" ? 290 : b.id === "boss3" || b.id === "boss_jingsan" ? 275 : 245;
        const spr = b.isHuaiwan ? "proj_dark" : b.id === "boss_jingsan" ? "proj_sakura" : b.id === "boss_szust" ? "proj_mirror" : b.id === "boss3" || b.id === "boss5" ? "proj_star" : b.id === "boss2" ? "proj_alert" : "proj_flash";
        this.pushEnemyProj({
          x: b.x,
          y: b.y - 28,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          r: b.isHuaiwan ? 10.5 : 9.5,
          dmg: Math.round(b.dmg * (b.isHuaiwan ? 1.0 : b.id === "boss_qinchuan" ? 0.45 : 0.85)),
          kind: b.isHuaiwan ? "dark" : "star",
          sprite: spr,
          eliteBullet: true,
          abyssBullet: !!b.isHuaiwan,
          life: 3.1,
        });
      }

      if (b.isHuaiwan || (b.id === "boss3" && b.phase === 2) || b.id === "boss5" || b.id === "boss4" || b.id === "boss_szust") {
        const beamCount = b.isHuaiwan ? 4 : b.id === "boss5" ? 4 : 2;
        for (let i = 0; i < beamCount; i++) {
          const a = Math.random() * Math.PI * 2;
          const dist = i === 0 ? 16 : 90 + Math.random() * 95;
          this.bossBeams.push({
            x: this.player.x + Math.cos(a) * dist,
            y: this.player.y + Math.sin(a) * dist,
            r: 52,
            warn: b.isHuaiwan ? 0.78 : 0.92,
            active: 0.3,
            hit: false,
            isDark: !!b.isHuaiwan,
          });
        }
      }
    }

    if ((b.id === "boss3" && b.phase === 2) || b.id === "boss4" || b.id === "boss_szust") {
      b.summonTimer -= dt;
      if (b.summonTimer <= 0 && this.enemies.length < 88) {
        b.summonTimer = 9.0;
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2;
          const k = b.id === "boss_szust" ? (i % 2 === 0 ? "mech_splitter" : "mech_reflector") : (i % 2 === 0 ? "mech_vampire" : "guard");
          this.spawnEnemy(k, this.player.x + Math.cos(a) * 340, this.player.y + Math.sin(a) * 340, 0.9, i === 0);
        }
      }
    }
  }

  // ==================== 投射物（空间网格加速 + 零分配弹射查找！） ====================
  updateProjectiles(dt) {
    for (let i = 0; i < this.projectiles.length; i++) {
      const pr = this.projectiles[i];
      pr.life -= dt;
      if (pr.life <= 0) continue;
      if (pr.spiral) {
        const ang = Math.atan2(pr.vy, pr.vx) + pr.turnRate * dt;
        const spd = Math.hypot(pr.vx, pr.vy);
        pr.vx = Math.cos(ang) * spd;
        pr.vy = Math.sin(ang) * spd;
      } else if (pr.boomerang) {
        pr.vx -= pr.dirX * 560 * dt;
        pr.vy -= pr.dirY * 560 * dt;
      }
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;

      let stopped = false;
      this.forEachEnemyInRadius(pr.x, pr.y, pr.r + 48, (e) => {
        if (stopped || pr.life <= 0) return;
        if (distSq(pr.x, pr.y, e.x, e.y - 16) <= (pr.r + e.r) * (pr.r + e.r)) {
          if (pr.boomerang) {
            if ((pr.hitCooldowns.get(e) || 0) > this.time) return;
            pr.hitCooldowns.set(e, this.time + 0.24);
            this.hitEnemy(e, pr.dmg, pr.weaponId, 95);
          } else if (pr.bouncing) {
            if (pr.hitSet.has(e)) return;
            pr.hitSet.add(e);
            this.hitEnemy(e, pr.dmg, pr.weaponId, 65);
            if (pr.bouncesLeft > 0) {
              pr.bouncesLeft--;
              if (pr.rampDmg) pr.dmg = Math.round(pr.dmg * 1.15);
              let best = null;
              let bestD2 = 340 * 340;
              for (let j = 0; j < this.enemies.length; j++) {
                const m = this.enemies[j];
                if (m.dead || pr.hitSet.has(m)) continue;
                const d2 = distSq(pr.x, pr.y, m.x, m.y);
                if (d2 < bestD2) { bestD2 = d2; best = m; }
              }
              if (best) {
                const a = Math.atan2(best.y - 16 - pr.y, best.x - pr.x);
                pr.vx = Math.cos(a) * pr.speed;
                pr.vy = Math.sin(a) * pr.speed;
                pr.life = Math.max(pr.life, 0.85);
              } else {
                pr.life = 0;
              }
              stopped = true;
            } else {
              pr.life = 0;
              stopped = true;
            }
          } else {
            if (pr.hitSet.has(e)) return;
            pr.hitSet.add(e);
            pr.pierce--;
            this.hitEnemy(e, pr.dmg, pr.weaponId, pr.kind?.startsWith("essay") ? 140 : 75);
            if (pr.pierce <= 0) { pr.life = 0; stopped = true; }
          }
        }
      });
      this.hitPropsInCircle(pr.x, pr.y, pr.r, pr.dmg);
    }
    compactInPlace(this.projectiles, (pr) => pr.life > 0);
  }

  updateSummonsAndBombs(dt) {
    for (let i = this.thrownBombs.length - 1; i >= 0; i--) {
      const tb = this.thrownBombs[i];
      tb.t += dt;
      if (tb.targetRef && !tb.targetRef.dead) {
        tb.tx = tb.targetRef.x;
        tb.ty = tb.targetRef.y;
      }
      if (tb.t >= tb.dur) {
        sound.playBomb();
        this.spawnParticles(tb.tx, tb.ty, tb.evolved ? "#ffe066" : "#ff5268", 14, 220);
        this.damageInCircle(tb.tx, tb.ty, tb.r, tb.dmg, "giftbox", 175, 0);
        if (tb.splitCount > 0) {
          for (let s = 0; s < tb.splitCount; s++) {
            const a = (s / tb.splitCount) * Math.PI * 2 + Math.random() * 0.4;
            this.thrownBombs.push({
              sx: tb.tx, sy: tb.ty,
              tx: tb.tx + Math.cos(a) * 85,
              ty: tb.ty + Math.sin(a) * 85,
              t: 0, dur: 0.32,
              r: tb.r * 0.65,
              dmg: Math.round(tb.dmg * 0.65),
              splitCount: 0,
              evolved: tb.evolved,
            });
          }
        }
        this.thrownBombs.splice(i, 1);
      }
    }

    for (let i = this.summons.length - 1; i >= 0; i--) {
      const sm = this.summons[i];
      sm.life -= dt;
      const tgt = this.findNearestEnemies(sm.x, sm.y, 1)[0];
      if (tgt) {
        const dx = tgt.x - sm.x;
        const dy = tgt.y - sm.y;
        const d = Math.hypot(dx, dy) || 1;
        sm.vx = (dx / d) * (sm.evolved ? 345 : 280);
        sm.vy = (dy / d) * (sm.evolved ? 345 : 280);
        if (d < tgt.r + 22) sm.life = 0;
      }
      sm.x += sm.vx * dt;
      sm.y += sm.vy * dt;

      sm.trailCd -= dt;
      if (sm.trailCd <= 0) {
        sm.trailCd = 0.25;
        this.damageInCircle(sm.x, sm.y, 26, Math.round(sm.dmg * 0.35), "megaphone", 40, 0.22);
      }

      if (sm.life <= 0) {
        this.spawnParticles(sm.x, sm.y - 14, sm.evolved ? "#ffe066" : "#5ef2a8", 12, 200);
        this.damageInCircle(sm.x, sm.y, sm.rad, sm.dmg, "megaphone", 180, 0);
        this.summons.splice(i, 1);
      }
    }
  }

  updateEnemyProjectiles(dt) {
    const p = this.player;
    const frozen = this.timeStopTimer > 0;
    for (const pr of this.enemyProjs) {
      if (frozen && !pr.abyssBullet) continue;
      pr.life -= dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      if (distSq(pr.x, pr.y, p.x, p.y - 18) <= (pr.r + p.r - 2) * (pr.r + p.r - 2)) {
        this.damagePlayer(pr.dmg, true);
        pr.life = 0;
      }
    }
    compactInPlace(this.enemyProjs, (pr) => pr.life > 0);
  }

  updateZonesAndEffects(dt) {
    const p = this.player;
    for (let i = 0; i < this.zones.length; i++) {
      const z = this.zones[i];
      z.life -= dt;
      z.tick -= dt;
      if (z.evolved) {
        z.x += (p.x - z.x) * 0.45 * dt;
        z.y += (p.y - z.y) * 0.45 * dt;
      }
      if (z.tick <= 0) {
        z.tick = 0.34;
        this.forEachEnemyInRadius(z.x, z.y, z.r + 48, (e) => {
          if (distSq(z.x, z.y, e.x, e.y) <= (z.r + e.r) * (z.r + e.r)) {
            if (!e.isHuaiwan) e.slowTimer = 0.55;
            this.hitEnemy(e, z.dmg, "pie", 0);
          }
        });
      }
    }
    compactInPlace(this.zones, (z) => z.life > 0);
    for (let i = 0; i < this.wardenZones.length; i++) this.wardenZones[i].life -= dt;
    compactInPlace(this.wardenZones, (w) => w.life > 0);
    for (let i = 0; i < this.slashes.length; i++) this.slashes[i].life -= dt;
    compactInPlace(this.slashes, (s) => s.life > 0);
    for (let i = 0; i < this.lightnings.length; i++) this.lightnings[i].life -= dt;
    compactInPlace(this.lightnings, (l) => l.life > 0);
    for (let i = 0; i < this.domainWaves.length; i++) this.domainWaves[i].life -= dt;
    compactInPlace(this.domainWaves, (dw) => dw.life > 0);
    for (let i = 0; i < this.backstabFlashes.length; i++) this.backstabFlashes[i].life -= dt;
    compactInPlace(this.backstabFlashes, (bs) => bs.life > 0);
    for (let i = 0; i < this.diplomaStrikes.length; i++) this.diplomaStrikes[i].life -= dt;
    compactInPlace(this.diplomaStrikes, (ds) => ds.life > 0);
    for (let i = 0; i < this.flashRings.length; i++) this.flashRings[i].life -= dt;
    compactInPlace(this.flashRings, (fr) => fr.life > 0);
    for (let i = 0; i < this.laserBeams.length; i++) this.laserBeams[i].life -= dt;
    compactInPlace(this.laserBeams, (lb) => lb.life > 0);

    for (let i = 0; i < this.bossBeams.length; i++) {
      const bm = this.bossBeams[i];
      if (bm.warn > 0) {
        bm.warn -= dt;
        if (bm.warn <= 0) {
          sound.playThunder();
          this.shake = Math.max(this.shake, 5);
        }
      } else {
        bm.active -= dt;
        if (!bm.hit && distSq(bm.x, bm.y, p.x, p.y) <= (bm.r + p.r) * (bm.r + p.r)) {
          bm.hit = true;
          this.damagePlayer((bm.isDark ? 46 : 34) + this.endlessCycle * 8, true);
        }
      }
    }
    compactInPlace(this.bossBeams, (bm) => bm.warn > 0 || bm.active > 0);

    // 虹夏一技能：蓄力 3 秒红色虚线 → 穿血直线攻击（命中附带 3 秒减速与流血！）
    for (let i = 0; i < this.hongxiaLasers.length; i++) {
      const hl = this.hongxiaLasers[i];
      if (hl.charge > 0) {
        hl.charge -= dt;
        if (hl.owner && !hl.owner.dead) {
          hl.x = hl.owner.x;
          hl.y = hl.owner.y - 26;
          // 前 2.1 秒平滑微调追踪龙哥，最后 0.9 秒锁定红虚线给玩家走位/翻滚躲避！
          if (hl.charge > 0.9) {
            hl.ang = Math.atan2(p.y - 18 - hl.y, p.x - hl.x);
          }
        }
        if (hl.charge <= 0) {
          sound.playThunder();
          this.shake = Math.max(this.shake, 7);
        }
      } else {
        hl.active -= dt;
        if (!hl.hit && !p.dead && p.dashTimer <= 0) {
          const x1 = hl.x, y1 = hl.y;
          const x2 = x1 + Math.cos(hl.ang) * hl.len;
          const y2 = y1 + Math.sin(hl.ang) * hl.len;
          const dx = x2 - x1, dy = y2 - y1;
          const len2 = dx * dx + dy * dy || 1;
          const t = clamp(((p.x - x1) * dx + (p.y - 18 - y1) * dy) / len2, 0, 1);
          const cx = x1 + t * dx, cy = y1 + t * dy;
          if (distSq(cx, cy, p.x, p.y - 18) <= (15 + p.r) * (15 + p.r)) {
            hl.hit = true;
            this.damagePlayer(hl.dmg, true);
            if (!p.dead) {
              p.bleedTimer = 3.0;
              p.bleedSlowTimer = 3.0;
              p.bleedTick = 0.5;
              this.addFloatText(p.x, p.y - 68, "🩸 穿血命中：减速+流血 3秒!", "#ff2a48", true);
            }
          }
        }
      }
    }
    compactInPlace(this.hongxiaLasers, (hl) => (hl.charge > 0 && (!hl.owner || !hl.owner.dead)) || hl.active > 0);

    // 虹夏二技能：长方形预警 → 远距离斩击（命中直接造成血量上限 20% 伤害！）
    for (let i = 0; i < this.hongxiaSlashes.length; i++) {
      const hs = this.hongxiaSlashes[i];
      if (hs.warn > 0) {
        hs.warn -= dt;
        if (hs.warn <= 0) {
          sound.playSlash();
          sound.playBomb();
          this.shake = Math.max(this.shake, 8);
        }
      } else {
        hs.active -= dt;
        if (!hs.hit && !p.dead && p.dashTimer <= 0) {
          const rx = p.x - hs.x;
          const ry = p.y - 16 - hs.y;
          const ca = Math.cos(-hs.ang);
          const sa = Math.sin(-hs.ang);
          const lx = rx * ca - ry * sa;
          const ly = rx * sa + ry * ca;
          if (lx >= -14 && lx <= hs.len + p.r * 0.6 && Math.abs(ly) <= hs.halfW + p.r * 0.55) {
            hs.hit = true;
            this.damagePlayerPercent(0.20, "虹夏斩击");
          }
        }
      }
    }
    compactInPlace(this.hongxiaSlashes, (hs) => (hs.warn > 0 && (!hs.owner || !hs.owner.dead)) || hs.active > 0);

    // 假红包诱饵炸弹倒计时与聚怪爆破（支持电磁/冰封组合技强化形态！）
    for (let i = this.lureBombs.length - 1; i >= 0; i--) {
      const lb = this.lureBombs[i];
      lb.life -= dt;
      if (lb.mode === "emp") {
        lb.zapCd = (lb.zapCd || 0) - dt;
        if (lb.zapCd <= 0) {
          lb.zapCd = 0.4;
          const st = this._st || this.getStats();
          const wid = Object.keys(this.weapons)[0] || "blade";
          this.damageInCircle(lb.x, lb.y, 130, Math.round(75 * st.dmgMult), wid, 0, 0);
        }
      }
      if (lb.life <= 0) {
        const st = this._st || this.getStats();
        const modeMult = lb.mode === "emp" ? 3.0 : lb.mode === "freeze" ? 2.6 : 1.0;
        const blastDmg = Math.round(280 * modeMult * st.dmgMult * (1 + this.player.level * 0.08));
        const wid = Object.keys(this.weapons)[0] || "blade";
        sound.playBomb();
        this.shake = Math.max(this.shake, 9);
        this.spawnParticles(lb.x, lb.y - 12, lb.mode === "freeze" ? "#82e8ff" : "#ff4458", 14, 240);
        this.spawnParticles(lb.x, lb.y - 12, "#ffe066", 10, 220);
        this.damageInCircle(lb.x, lb.y, lb.blastR, blastDmg, wid, 260, 0);
        const dropCount = lb.mode === "freeze" ? 6 : 3;
        for (let g = 0; g < dropCount; g++) {
          const a = (g / dropCount) * Math.PI * 2;
          this.gems.push({ x: lb.x + Math.cos(a) * 28, y: lb.y + Math.sin(a) * 28, xp: lb.mode === "freeze" ? 42 : 28, tier: lb.mode === "freeze" ? 2 : 1, magnetized: lb.mode === "emp" });
        }
        if (lb.mode === "emp") {
          this.gems.forEach((g) => (g.magnetized = true));
          sound.playMagnet();
        }
        this.addFloatText(lb.x, lb.y - 42, lb.mode === "emp" ? "🧲 电磁核爆+全屏吸金！" : lb.mode === "freeze" ? "💎 冰晶假红包核爆！" : "🧧 假红包爆破！", "#ffe066", true);
        this.lureBombs.splice(i, 1);
      }
    }
    for (let i = 0; i < this.thanosSnapRings.length; i++) this.thanosSnapRings[i].life -= dt;
    compactInPlace(this.thanosSnapRings, (sr) => sr.life > 0);
  }

  // 检查并触发 6 大街机道具两两融合组合技！
  tryTriggerItemCombo(newKind) {
    const candidates = [];
    if (this.ebikeTimer > 0 && newKind !== "ebike") candidates.push("ebike");
    if (this.superBatteryTimer > 0 && newKind !== "superbattery") candidates.push("superbattery");
    if (this.timeStopTimer > 0 && newKind !== "timestop") candidates.push("timestop");
    if (this.lureBombs.length > 0 && newKind !== "fakepacket") candidates.push("fakepacket");
    if (this.lastStreetItem && this.lastStreetItem.kind !== newKind && this.time - this.lastStreetItem.at <= 6.5) {
      if (!candidates.includes(this.lastStreetItem.kind)) candidates.push(this.lastStreetItem.kind);
    }
    this.lastStreetItem = { kind: newKind, at: this.time };
    if (candidates.length === 0) return null;

    const partner = candidates[0];
    const combo = ITEM_COMBOS.find((c) => c.pair.includes(newKind) && c.pair.includes(partner));
    if (!combo) return null;

    this.activeCombo = { id: combo.id, name: combo.name, color: combo.color, timer: combo.dur, maxTimer: combo.dur, tickCd: 0.2 };
    this.player.comboId = combo.id;
    sound.playCombo();
    this.flashAlpha = 0.2;

    if (combo.id === "thunder_ebike") {
      this.ebikeTimer = Math.max(this.ebikeTimer, combo.dur);
      this.superBatteryTimer = Math.max(this.superBatteryTimer, combo.dur);
    } else if (combo.id === "ice_ebike") {
      this.ebikeTimer = Math.max(this.ebikeTimer, combo.dur);
      this.timeStopTimer = Math.max(this.timeStopTimer + 3.0, 6.5);
    } else if (combo.id === "bomb_ebike") {
      this.ebikeTimer = Math.max(this.ebikeTimer, combo.dur);
    } else if (combo.id === "quantum_stop") {
      this.timeStopTimer = Math.max(this.timeStopTimer + 2.5, combo.dur);
      this.superBatteryTimer = Math.max(this.superBatteryTimer, combo.dur);
    } else if (combo.id === "emp_packet") {
      const targetLure = this.lureBombs[this.lureBombs.length - 1];
      if (targetLure) {
        targetLure.mode = "emp";
        targetLure.pullR = 480;
        targetLure.blastR = 230;
        targetLure.life = Math.max(targetLure.life, 3.0);
      } else {
        this.lureBombs.push({ x: this.player.x, y: this.player.y, life: 3.2, maxLife: 3.2, pullR: 480, blastR: 230, mode: "emp" });
      }
    } else if (combo.id === "freeze_packet") {
      this.timeStopTimer = Math.max(this.timeStopTimer, 5.0);
      const targetLure = this.lureBombs[this.lureBombs.length - 1];
      if (targetLure) {
        targetLure.mode = "freeze";
        targetLure.blastR = 225;
        targetLure.life = Math.max(targetLure.life, 3.4);
      } else {
        this.lureBombs.push({ x: this.player.x, y: this.player.y, life: 3.4, maxLife: 3.4, pullR: 380, blastR: 225, mode: "freeze" });
      }
    }

    this.addFloatText(this.player.x, this.player.y - 76, `⚡ 组合技：${combo.name}！`, combo.color, true);
    this.cb.onToast?.(`⚡ 道具融合组合技触发：【${combo.name}】！`, combo.desc, 4.6);
    return combo;
  }

  updateGemsAndPickups(dt) {
    const p = this.player;
    const st = this.getStats();
    const magR2 = st.magnetR * st.magnetR;

    for (let i = this.gems.length - 1; i >= 0; i--) {
      const g = this.gems[i];
      const d2 = distSq(g.x, g.y, p.x, p.y);
      if (d2 < magR2) g.magnetized = true;
      if (g.magnetized) {
        const d = Math.sqrt(d2) || 1;
        g.x += ((p.x - g.x) / d) * 580 * dt;
        g.y += ((p.y - g.y) / d) * 580 * dt;
        if (d < 24) {
          this.gems.splice(i, 1);
          sound.playGem();
          p.coins += Math.ceil(g.xp * 0.65 * st.greedMult);
          if (this.gainXp(g.xp)) return true;
        }
      }
    }

    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      pk.bob += dt * 4;
      if (distSq(pk.x, pk.y, p.x, p.y) < 38 * 38) {
        this.pickups.splice(i, 1);
        if (pk.kind === "chest") {
          this.openBossChest();
          return true;
        } else if (pk.kind === "coffee") {
          const h = Math.round(p.maxHp * 0.42);
          p.hp = Math.min(p.maxHp, p.hp + h);
          sound.playLevelUp();
          this.setMood("smug", 1.2);
          this.addFloatText(p.x, p.y - 54, `鳄鱼眼泪 +${h}血`, "#72f5b4", true);
        } else if (pk.kind === "magnet") {
          sound.playMagnet();
          this.gems.forEach((g) => (g.magnetized = true));
          this.addFloatText(p.x, p.y - 54, "全城卷款吸金！", "#72d6ff", true);
        } else if (pk.kind === "bomb") {
          sound.playBomb();
          this.flashAlpha = 0.45;
          this.shake = 12;
          for (const e of this.enemies) {
            if (!e.dead && !e.isBoss && !e.namedElite && distSq(e.x, e.y, p.x, p.y) < 780 * 780) this.killEnemy(e);
          }
          this.enemyProjs = [];
          this.addFloatText(p.x, p.y - 54, "终极甩锅清屏炸弹！", "#ffcf5c", true);
        } else if (pk.kind === "bag") {
          const gold = Math.round(260 * st.greedMult);
          p.coins += gold;
          sound.playGem();
          this.addFloatText(p.x, p.y - 54, `+${gold} 昧心钱`, "#ffe066", true);
        } else if (pk.kind === "combo_box") {
          sound.playChestOpen(false);
          const pool = ["ebike", "superbattery", "timestop", "fakepacket"];
          const aIdx = Math.floor(Math.random() * pool.length);
          const bIdx = (aIdx + 1 + Math.floor(Math.random() * (pool.length - 1))) % pool.length;
          this.pickups.push({ x: pk.x - 48, y: pk.y, kind: pool[aIdx], bob: 0 });
          this.pickups.push({ x: pk.x + 48, y: pk.y, kind: pool[bIdx], bob: 2 });
          this.spawnParticles(pk.x, pk.y - 12, "#ffe066", 12, 200);
          this.addFloatText(p.x, p.y - 62, "🎁 爆出双道具！连捡触发组合技！", "#ffe066", true);
        } else if (pk.kind === "ebike") {
          this.ebikeTimer = 8.5;
          this.ebikeRamCd = 0;
          this.player.ebikeTimer = 8.5;
          sound.playHorn();
          this.setMood("smug", 2.5);
          if (!this.tryTriggerItemCombo("ebike")) {
            this.addSpeechBubble(p, "龙哥：滴滴！二手电瓶车全速飙车，撞飞这帮讨债的！", "rgba(24, 26, 42, 0.94)", "#ffe066", 3.4);
            this.addFloatText(p.x, p.y - 62, "🛵 骑上二手电瓶车！飙车碾压 8.5s!", "#ffe066", true);
            this.cb.onToast?.("🛵 龙哥骑上了【无牌二手电瓶车】！", "8.5秒内移速 +65%、免疫减速、减伤 50%！再捡一件其他道具可触发融合组合技！", 3.6);
          }
        } else if (pk.kind === "superbattery") {
          this.superBatteryTimer = 10.0;
          sound.playOverclock();
          if (!this.tryTriggerItemCombo("superbattery")) {
            this.addFloatText(p.x, p.y - 62, "🔋 白嫖超载充电宝：攻速狂飙 10s!", "#72f0ff", true);
            this.cb.onToast?.("🔋 拾取【超载共享充电宝】！", "10秒内全武器冷却 -45%！连捡电瓶车/时停/假红包可触发融合组合技！", 3.4);
          }
        } else if (pk.kind === "timestop") {
          this.timeStopTimer = 5.5;
          sound.playTimeStop();
          this.flashAlpha = 0.16;
          if (!this.tryTriggerItemCombo("timestop")) {
            this.addFloatText(p.x, p.y - 62, "❄️ 撤回控评时停 5.5s!", "#9ce6ff", true);
            this.cb.onToast?.("❄️ 触发【撤回控评时停遥控器】！", "5.5秒冻结全场非 Boss 怪与普通敌弹！再捡其他道具可融合升级！", 3.4);
          }
        } else if (pk.kind === "fakepacket") {
          sound.playRelic();
          this.lureBombs.push({ x: p.x, y: p.y, life: 3.4, maxLife: 3.4, pullR: 340, blastR: 165, mode: "normal" });
          if (!this.tryTriggerItemCombo("fakepacket")) {
            this.addFloatText(p.x, p.y - 62, "🧧 丢出假红包诱饵！吸引怪群自爆!", "#ff8599", true);
            this.cb.onToast?.("🧧 抛出【百元假红包诱饵】！", "吸引周围小怪疯狂抢红包聚堆，3.4 秒后爆破！", 3.4);
          }
        } else if (pk.kind === "snack") {
          if (this.followers.length < 3) {
            this.recruitedEver = true;
            this.followers.push({ x: p.x + 32, y: p.y, ang: Math.random() * 6, shootCd: 0.5, dmgBoost: 1, facing: 1 });
            this.addFloatText(p.x, p.y - 54, "捡到小零食：龙小弟入队！", "#72f5b4", true);
          } else {
            p.coins += 300;
            this.addFloatText(p.x, p.y - 54, "小弟零食包 +300钱", "#ffe066", true);
          }
        }
      }
    }

    for (const pr of this.props) {
      if (pr.hitFlash > 0) pr.hitFlash -= dt;
    }
    return false;
  }

  updateParticles(dt) {
    for (let i = 0; i < this.particles.length; i++) {
      const pt = this.particles[i];
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.94; pt.vy *= 0.94;
    }
    compactInPlace(this.particles, (pt) => pt.life > 0);
    for (let i = 0; i < this.floatTexts.length; i++) { this.floatTexts[i].life -= dt; this.floatTexts[i].y += this.floatTexts[i].vy * dt; }
    compactInPlace(this.floatTexts, (ft) => ft.life > 0);
    for (let i = 0; i < this.speechBubbles.length; i++) this.speechBubbles[i].life -= dt;
    compactInPlace(this.speechBubbles, (sb) => sb.life > 0 && sb.target && !sb.target.dead);
    for (let i = 0; i < this.afterimages.length; i++) this.afterimages[i].alpha -= dt * 2.5;
    compactInPlace(this.afterimages, (ai) => ai.alpha > 0);
  }

  getRunSummary(victory = false, ending = null) {
    const weaponStats = Object.entries(this.weapons).map(([id, st]) => {
      const def = WEAPONS[id];
      const total = Math.round(this.damageByWeapon[id] || 0);
      return {
        id,
        iconKey: st.evolved ? def.evoIconKey : def.iconKey,
        name: st.evolved ? (st.overLv > 0 ? `${def.evoName}+${st.overLv}` : def.evoName) : def.name,
        evolved: st.evolved,
        lv: st.lv,
        overLv: st.overLv || 0,
        damage: total,
        dps: Math.round(total / Math.max(1, this.time)),
      };
    }).sort((a, b) => b.damage - a.damage);

    return {
      victory,
      endingId: ending?.id || "",
      endingTitle: ending?.title || "",
      ending,
      skin: this.skinDef.id,
      time: this.time,
      level: this.player.level,
      kills: this.player.kills,
      coins: this.player.coins,
      endlessCycle: this.endlessCycle,
      followersCount: this.followers.length,
      evolvedCount: Object.values(this.weapons).filter((w) => w.evolved).length,
      weaponStats,
    };
  }

  emitHud() {
    const activeStatuses = [];
    if (this.player.bleedTimer > 0 || this.player.bleedSlowTimer > 0) {
      const t = Math.max(this.player.bleedTimer, this.player.bleedSlowTimer);
      activeStatuses.push({ label: `🩸 流血+减速 ${t.toFixed(1)}s`, positive: false });
    }
    if (this.activeCombo) {
      activeStatuses.push({ label: `${this.activeCombo.name} ${this.activeCombo.timer.toFixed(1)}s`, positive: true });
    }
    if (this.ebikeTimer > 0) {
      activeStatuses.push({ label: `🛵 电瓶车飙车 ${this.ebikeTimer.toFixed(1)}s`, positive: true });
    }
    if (this.superBatteryTimer > 0) {
      activeStatuses.push({ label: `🔋 充电宝超频 ${this.superBatteryTimer.toFixed(1)}s`, positive: true });
    }
    if (this.timeStopTimer > 0) {
      activeStatuses.push({ label: `❄️ 时停控评 ${this.timeStopTimer.toFixed(1)}s`, positive: true });
    }
    if (this.spotlightBuffTimer > 0) {
      activeStatuses.push({ label: `📸 补光狂潮 ${Math.ceil(this.spotlightBuffTimer)}s`, positive: true });
    }
    for (let i = 0; i < this.statusEffects.length; i++) {
      const ef = this.statusEffects[i];
      activeStatuses.push({ label: `${ef.label} ${Math.ceil(ef.timer)}s`, positive: ef.positive });
    }
    this.cb.onHud?.({
      player: this.player,
      bosses: this.activeBosses.filter((b) => !b.dead),
      time: this.time,
      stage: this.getCurrentStage(),
      endlessMode: this.endlessMode,
      endlessCycle: this.endlessCycle,
      endlessModifiers: this.endlessModifiers,
      activeStatuses,
      followersCount: this.followers.length,
      weapons: this.weapons,
      passives: this.passives,
    });
  }

  // ==================== 通透分层渲染：地面法阵 -> 角色怪 -> 清爽技能 -> 高对比置顶敌方弹幕 -> 骂龙气泡！ ====================
  render() {
    const ctx = this.ctx;
    const W = this.viewW;
    const H = this.viewH;
    const p = this.player;
    const sx = this.shake > 0 ? (Math.random() - 0.5) * this.shake * 1.4 : 0;
    const sy = this.shake > 0 ? (Math.random() - 0.5) * this.shake * 1.4 : 0;
    const camX = p.x - W / 2 + sx;
    const camY = p.y - H / 2 + sy;
    const stage = this.getCurrentStage();

    ctx.fillStyle = stage.tint;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.translate(-Math.floor(camX), -Math.floor(camY));

    // 1. 无缝地砖
    const pat = assets.getTilePattern(ctx, stage.tileKey);
    if (pat) {
      ctx.fillStyle = pat;
      ctx.fillRect(Math.floor(camX) - 4, Math.floor(camY) - 4, W + 8, H + 8);
      ctx.fillStyle = this.endlessMode ? "rgba(22, 6, 16, 0.28)" : "rgba(8, 10, 18, 0.22)";
      ctx.fillRect(Math.floor(camX) - 4, Math.floor(camY) - 4, W + 8, H + 8);
    }

    // 2. 清爽极细地面法阵层 + 禁闭官红紫封锁环
    renderGroundWeaponEffects(ctx, this);

    for (let i = 0; i < this.wardenZones.length; i++) {
      const wz = this.wardenZones[i];
      ctx.save();
      ctx.globalAlpha = clamp(wz.life / 0.6, 0, 1) * 0.55;
      ctx.fillStyle = "rgba(120, 26, 98, 0.14)";
      ctx.beginPath(); ctx.arc(wz.x, wz.y, wz.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#e85cff";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 5]);
      ctx.stroke();
      ctx.restore();
    }

    // 3. 经验钞票
    const cashGreen = assets.get("drop_cash_green");
    const cashGold = assets.get("drop_cash_gold");
    const cashRed = assets.get("drop_cash_red");
    for (const g of this.gems) {
      if (g.x < camX - 24 || g.x > camX + W + 24 || g.y < camY - 24 || g.y > camY + H + 24) continue;
      const img = g.tier === 2 ? cashRed : g.tier === 1 ? cashGold : cashGreen;
      if (img) {
        ctx.imageSmoothingEnabled = false;
        const sz = g.tier === 2 ? 20 : g.tier === 1 ? 17 : 14;
        ctx.drawImage(img, g.x - sz / 2, g.y - sz / 2, sz, sz);
      } else {
        ctx.fillStyle = g.tier === 2 ? "#ff6884" : g.tier === 1 ? "#ffe066" : "#5ef2a8";
        ctx.fillRect(g.x - 5, g.y - 4, 10, 8);
      }
    }

    // 4. 补给道具 & 黄金宝箱
    for (const pk of this.pickups) {
      const by = pk.y + Math.sin(pk.bob) * 5;
      ctx.save();
      ctx.translate(pk.x, by);
      const ik =
        pk.kind === "chest" ? "drop_chest" :
        pk.kind === "combo_box" ? "item_combo_box" :
        pk.kind === "ebike" ? "item_ebike" :
        pk.kind === "superbattery" ? "item_superbattery" :
        pk.kind === "timestop" ? "item_timestop" :
        pk.kind === "fakepacket" ? "item_fakepacket" :
        pk.kind === "coffee" ? "item_coffee" :
        pk.kind === "magnet" ? "item_magnet" :
        pk.kind === "bomb" ? "item_bomb" :
        pk.kind === "snack" ? "item_snack" : "drop_cash_gold";
      const img = assets.get(ik);
      const isSpecialItem = pk.kind === "combo_box" || pk.kind === "ebike" || pk.kind === "superbattery" || pk.kind === "timestop" || pk.kind === "fakepacket";
      if (pk.kind === "chest" || isSpecialItem) {
        ctx.strokeStyle = pk.kind === "chest" || pk.kind === "combo_box" ? "rgba(255, 224, 90, 0.78)" : pk.kind === "ebike" ? "#ffe066" : pk.kind === "timestop" ? "#82e8ff" : pk.kind === "superbattery" ? "#5ef2a8" : "#ff6884";
        ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.arc(0, 0, 22 + Math.sin(pk.bob) * 2.5, 0, Math.PI * 2); ctx.stroke();
      }
      if (img) {
        ctx.imageSmoothingEnabled = false;
        const sz = pk.kind === "chest" || pk.kind === "combo_box" ? 38 : pk.kind === "ebike" ? 40 : isSpecialItem ? 32 : 26;
        ctx.drawImage(img, -sz / 2, -sz / 2, sz, sz);
      }
      if (pk.kind === "chest" || isSpecialItem) {
        ctx.fillStyle = pk.kind === "chest" || pk.kind === "combo_box" ? "#fff5be" : pk.kind === "ebike" ? "#ffe066" : pk.kind === "timestop" ? "#9ce6ff" : pk.kind === "superbattery" ? "#72f5b4" : "#ff94a8";
        ctx.font = "bold 11px Microsoft YaHei, sans-serif";
        ctx.textAlign = "center";
        const lbl = pk.kind === "chest" ? "★ 超武宝箱" : pk.kind === "combo_box" ? "🎁 双道具融合箱" : pk.kind === "ebike" ? "🛵 二手电瓶车" : pk.kind === "superbattery" ? "🔋 超载充电宝" : pk.kind === "timestop" ? "❄️ 时停遥控器" : "🧧 假红包诱饵";
        ctx.fillText(lbl, 0, -24);
      }
      ctx.restore();
    }

    // 4.5 已投掷的假红包诱饵炸弹渲染（闪烁倒计时吸引怪群！）
    const fpImg = assets.get("item_fakepacket");
    for (let i = 0; i < this.lureBombs.length; i++) {
      const lb = this.lureBombs[i];
      ctx.save();
      ctx.translate(lb.x, lb.y);
      ctx.strokeStyle = "rgba(255, 86, 112, 0.65)";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([7, 5]);
      ctx.beginPath(); ctx.arc(0, 0, lb.blastR * (0.45 + 0.55 * (1 - lb.life / lb.maxLife)), 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      if (fpImg) {
        ctx.imageSmoothingEnabled = false;
        const pulse = 32 + Math.sin(this.time * 18) * 3;
        ctx.drawImage(fpImg, -pulse / 2, -pulse / 2, pulse, pulse);
      }
      ctx.fillStyle = "#ffe066";
      ctx.font = "bold 11px Microsoft YaHei, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`🧧 抢红包爆破 ${lb.life.toFixed(1)}s`, 0, -24);
      ctx.restore();
    }

    for (const ai of this.afterimages) {
      ctx.save();
      ctx.globalAlpha = ai.alpha * 0.4;
      ctx.fillStyle = "#d92b44";
      ctx.beginPath(); ctx.ellipse(ai.x, ai.y - 24, 15, 22, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // 5. 地图龙小弟 NPC（含女 Boss 景三伪装！）+ 奇遇祭坛
    const xdImg = assets.get("npc_xiaodi");
    for (const npc of this.npcs) {
      ctx.save();
      ctx.translate(npc.x, npc.y);
      ctx.strokeStyle = "rgba(94, 242, 168, 0.75)";
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, 24 + Math.sin(npc.bob) * 2.5, 0, Math.PI * 2); ctx.stroke();
      if (xdImg) {
        ctx.imageSmoothingEnabled = false;
        const dh = 54;
        const dw = (xdImg.width / xdImg.height) * dh;
        ctx.drawImage(xdImg, -dw / 2, -dh + 4, dw, dh);
      }
      ctx.fillStyle = "#5ef2a8";
      ctx.font = "bold 11px Microsoft YaHei, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("龙小弟(靠近互动)", 0, -58);
      ctx.restore();
    }

    for (const rel of this.relics) {
      ctx.save();
      ctx.translate(rel.x, rel.y);
      ctx.strokeStyle = rel.color;
      ctx.lineWidth = 1.8;
      ctx.setLineDash([6, 4]);
      ctx.beginPath(); ctx.arc(0, 0, 28 + Math.sin(rel.bob) * 3, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      const rImg = assets.get(rel.sprite);
      if (rImg) {
        ctx.imageSmoothingEnabled = false;
        const dh = 62;
        const dw = (rImg.width / rImg.height) * dh;
        ctx.drawImage(rImg, -dw / 2, -dh + 6, dw, dh);
      }
      ctx.fillStyle = rel.color;
      ctx.font = "bold 11px Microsoft YaHei, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(rel.label, 0, -64);
      ctx.restore();
    }

    // 机制怪：黑料汲取吃瓜怪紫色细连线
    if (this.vampireTethers.length > 0) {
      ctx.save();
      ctx.strokeStyle = "rgba(196, 98, 255, 0.65)";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 4]);
      for (let i = 0; i < this.vampireTethers.length; i++) {
        const vt = this.vampireTethers[i];
        ctx.beginPath(); ctx.moveTo(vt.x1, vt.y1); ctx.lineTo(vt.x2, vt.y2); ctx.stroke();
      }
      ctx.restore();
    }

    // 6. Y 轴深度排序渲染实体
    const renderList = [
      ...this.enemies.filter((e) => !e.dead && e.x > camX - 100 && e.x < camX + W + 100 && e.y > camY - 130 && e.y < camY + H + 130).map((e) => ({ kind: "enemy", y: e.y, ref: e })),
      ...this.props.filter((pr) => pr.x > camX - 90 && pr.x < camX + W + 90 && pr.y > camY - 90 && pr.y < camY + H + 90).map((pr) => ({ kind: "prop", y: pr.y, ref: pr })),
      ...this.obstacles.filter((ob) => ob.x > camX - 90 && ob.x < camX + W + 90 && ob.y > camY - 120 && ob.y < camY + H + 120).map((ob) => ({ kind: "obs", y: ob.y, ref: ob })),
      ...this.followers.map((f) => ({ kind: "follower", y: f.y, ref: f })),
      { kind: "player", y: p.y },
    ];
    renderList.sort((a, b) => a.y - b.y);

    for (const item of renderList) {
      if (item.kind === "player") {
        drawLonggeSurvivor(ctx, p);
        ctx.strokeStyle = "rgba(240, 184, 87, 0.14)";
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(p.x, p.y - 12, this.getStats().magnetR, 0, Math.PI * 2); ctx.stroke();
      } else if (item.kind === "follower") {
        const f = item.ref;
        ctx.save();
        ctx.translate(f.x, f.y);
        if (f.facing < 0) ctx.scale(-1, 1);
        if (xdImg) {
          ctx.imageSmoothingEnabled = false;
          const dh = 44;
          const dw = (xdImg.width / xdImg.height) * dh;
          ctx.drawImage(xdImg, -dw / 2, -dh + 4, dw, dh);
        }
        ctx.restore();
      } else if (item.kind === "prop") {
        const pr = item.ref;
        const img = assets.get(pr.kind === "vending" ? "prop_vending" : "prop_newsstand");
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        if (pr.hitFlash > 0) ctx.globalAlpha = 0.72;
        if (img) {
          const dh = 64;
          const dw = (img.width / img.height) * dh;
          ctx.drawImage(img, pr.x - dw / 2, pr.y - dh + 6, dw, dh);
        }
        ctx.restore();
      } else if (item.kind === "obs") {
        const ob = item.ref;
        const img = assets.get(ob.kind === "lamp" ? "prop_lamp" : "prop_barricade");
        ctx.save();
        if (ob.kind === "lamp") {
          ctx.fillStyle = "rgba(255, 210, 120, 0.08)";
          ctx.beginPath(); ctx.arc(ob.x, ob.y - 16, 68, 0, Math.PI * 2); ctx.fill();
        }
        ctx.imageSmoothingEnabled = false;
        if (img) {
          const dh = ob.kind === "lamp" ? 86 : 46;
          const dw = (img.width / img.height) * dh;
          ctx.drawImage(img, ob.x - dw / 2, ob.y - dh + 6, dw, dh);
        }
        ctx.restore();
      } else {
        this.drawEnemy(ctx, item.ref);
      }
    }

    // 7. 清爽透视玩家技能前景层（位于敌弹下方，绝不盖住敌弹！）
    renderWeaponEffects(ctx, this);

    // 8. 最高优先级置顶渲染：高辨识度敌方弹幕 & Boss 预警雷柱！
    for (const pr of this.enemyProjs) {
      ctx.save();
      ctx.translate(pr.x, pr.y);
      const sprImg = pr.sprite ? assets.get(pr.sprite) : null;
      if (sprImg) {
        ctx.imageSmoothingEnabled = false;
        ctx.rotate(Math.atan2(pr.vy, pr.vx));
        const sz = pr.r * 2.5;
        ctx.drawImage(sprImg, -sz / 2, -sz / 2, sz, sz);
      } else {
        ctx.fillStyle = pr.kind === "sakura" ? "#ff79c6" : pr.kind === "flash" ? "#fff5b8" : pr.kind === "star" ? "#82e8ff" : "#ff364f";
        ctx.beginPath(); ctx.arc(0, 0, pr.r, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2.2; ctx.stroke();
      }
      ctx.restore();
    }

    for (const bm of this.bossBeams) {
      ctx.save();
      if (bm.warn > 0) {
        ctx.fillStyle = bm.isDark ? "rgba(18, 6, 26, 0.36)" : "rgba(255, 68, 92, 0.18)";
        ctx.beginPath(); ctx.arc(bm.x, bm.y, bm.r, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = bm.isDark ? "#ff2a48" : "#ffe066"; ctx.lineWidth = 2; ctx.stroke();
      } else {
        ctx.fillStyle = bm.isDark ? "rgba(18, 6, 24, 0.84)" : "rgba(255, 58, 86, 0.65)";
        ctx.fillRect(bm.x - bm.r * 0.45, bm.y - 360, bm.r * 0.9, 360);
        ctx.fillStyle = bm.isDark ? "#ff2a48" : "#fff6db";
        ctx.fillRect(bm.x - bm.r * 0.14, bm.y - 360, bm.r * 0.28, 360);
      }
      ctx.restore();
    }

    // 虹夏一技能渲染：蓄力 3 秒红色虚线路径 → 穿血猩红直线光束！
    for (let i = 0; i < this.hongxiaLasers.length; i++) {
      const hl = this.hongxiaLasers[i];
      const x2 = hl.x + Math.cos(hl.ang) * hl.len;
      const y2 = hl.y + Math.sin(hl.ang) * hl.len;
      ctx.save();
      if (hl.charge > 0) {
        const locked = hl.charge <= 0.9;
        ctx.strokeStyle = locked ? "#ff1c38" : "rgba(255, 42, 72, 0.85)";
        ctx.lineWidth = locked ? 2.8 : 2.0;
        ctx.setLineDash([11, 7]);
        ctx.beginPath();
        ctx.moveTo(hl.x, hl.y);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.setLineDash([]);
        // 蓄力倒计时标注
        ctx.fillStyle = "#ff4058";
        ctx.font = "bold 11px Microsoft YaHei, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(`穿血蓄力 ${hl.charge.toFixed(1)}s`, hl.x, hl.y - 34);
      } else {
        const a = clamp(hl.active / 0.28, 0, 1);
        ctx.globalAlpha = a;
        ctx.strokeStyle = "#b80022";
        ctx.lineWidth = 22 * a + 4;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(hl.x, hl.y);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.strokeStyle = "#ff4260";
        ctx.lineWidth = 10 * a + 2;
        ctx.stroke();
        ctx.strokeStyle = "#ffe6eb";
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      ctx.restore();
    }

    // 虹夏二技能渲染：长方形红色预警区 → 远距离猩红金斩击波！
    for (let i = 0; i < this.hongxiaSlashes.length; i++) {
      const hs = this.hongxiaSlashes[i];
      ctx.save();
      ctx.translate(hs.x, hs.y);
      ctx.rotate(hs.ang);
      if (hs.warn > 0) {
        const prog = 1 - hs.warn / hs.maxWarn;
        ctx.fillStyle = `rgba(255, 36, 68, ${0.14 + prog * 0.22})`;
        ctx.fillRect(0, -hs.halfW, hs.len, hs.halfW * 2);
        // 渐进填充条提示斩击即将落下
        ctx.fillStyle = "rgba(255, 48, 80, 0.28)";
        ctx.fillRect(0, -hs.halfW, hs.len * prog, hs.halfW * 2);
        ctx.strokeStyle = "#ff2a48";
        ctx.lineWidth = 2.2;
        ctx.setLineDash([8, 5]);
        ctx.strokeRect(0, -hs.halfW, hs.len, hs.halfW * 2);
        ctx.setLineDash([]);
      } else {
        const a = clamp(hs.active / 0.24, 0, 1);
        ctx.globalAlpha = a;
        ctx.fillStyle = "rgba(220, 18, 52, 0.72)";
        ctx.fillRect(0, -hs.halfW, hs.len, hs.halfW * 2);
        ctx.fillStyle = "#fff0cc";
        ctx.fillRect(0, -hs.halfW * 0.22, hs.len, hs.halfW * 0.44);
        ctx.strokeStyle = "#ffe066";
        ctx.lineWidth = 2.5;
        ctx.strokeRect(0, -hs.halfW, hs.len, hs.halfW * 2);
      }
      ctx.restore();
    }

    // 灭霸响指爆发紫金细环
    for (let i = 0; i < this.thanosSnapRings.length; i++) {
      const sr = this.thanosSnapRings[i];
      const prog = 1 - sr.life / sr.maxLife;
      ctx.save();
      ctx.globalAlpha = clamp(1 - prog, 0, 1) * 0.78;
      ctx.strokeStyle = "#d282ff";
      ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.arc(sr.x, sr.y, sr.r * (0.4 + 0.6 * prog), 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }

    // 9. 粒子与伤害飘字
    for (const pt of this.particles) {
      ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
    }
    ctx.globalAlpha = 1;

    for (const ft of this.floatTexts) {
      ctx.save();
      ctx.globalAlpha = clamp(ft.life / ft.maxLife, 0, 1);
      ctx.font = ft.big ? "bold 15px Microsoft YaHei, sans-serif" : "bold 11.5px Microsoft YaHei, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#000";
      ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }

    // 10. 群友 Sakura/波兰 & 漫展伙伴骂龙 + 龙哥犯贱对话气泡！
    for (const sb of this.speechBubbles) {
      const a = clamp(sb.life / 0.45, 0, 1);
      const tx = sb.target.x;
      const ty = sb.target.y - (sb.target.drawH || 66) - 24;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.font = "bold 11.5px Microsoft YaHei, sans-serif";
      const tw = Math.min(270, ctx.measureText(sb.text).width + 18);
      const bx = tx - tw / 2;
      const by = ty - 22;
      ctx.fillStyle = sb.bg;
      ctx.fillRect(bx, by, tw, 22);
      ctx.strokeStyle = sb.border;
      ctx.lineWidth = 1.8;
      ctx.strokeRect(bx, by, tw, 22);
      ctx.fillStyle = "#fff8ee";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(sb.text, tx, by + 11, tw - 10);
      ctx.restore();
    }

    ctx.restore();

    // 屏幕边缘指向标：Boss、群友双子精英、宝箱、龙小弟
    for (const b of this.activeBosses) {
      if (!b.dead) this.drawOffscreenIndicator(ctx, b, "#ff3b52", "BOSS", W, H, camX, camY);
    }
    for (const e of this.enemies) {
      if (!e.dead && e.namedElite) {
        this.drawOffscreenIndicator(ctx, e, e.tagColor, e.shortTag, W, H, camX, camY);
      }
    }
    const chest = this.pickups.find((pk) => pk.kind === "chest");
    if (chest) this.drawOffscreenIndicator(ctx, chest, "#ffe066", "宝箱", W, H, camX, camY);
    const spItem = this.pickups.find((pk) => pk.kind === "combo_box" || pk.kind === "ebike" || pk.kind === "superbattery" || pk.kind === "timestop" || pk.kind === "fakepacket");
    if (spItem) this.drawOffscreenIndicator(ctx, spItem, "#ffbe5c", spItem.kind === "combo_box" ? "融合箱" : spItem.kind === "ebike" ? "电驴" : "道具", W, H, camX, camY);
    if (this.npcs[0]) this.drawOffscreenIndicator(ctx, this.npcs[0], "#5ef2a8", "小弟", W, H, camX, camY);
    if (this.relics[0]) this.drawOffscreenIndicator(ctx, this.relics[0], this.relics[0].color, "奇遇", W, H, camX, camY);

    if (this.timeStopTimer > 0) {
      ctx.fillStyle = "rgba(72, 188, 255, 0.12)";
      ctx.fillRect(0, 0, W, H);
    }
    if (this.flashAlpha > 0) {
      ctx.fillStyle = `rgba(255, 244, 214, ${Math.min(0.28, this.flashAlpha)})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  drawEnemy(ctx, e) {
    if (e.chargePrep > 0) {
      ctx.save();
      ctx.strokeStyle = "rgba(255, 64, 88, 0.85)";
      ctx.lineWidth = 2.5;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(e.x, e.y - 16);
      ctx.lineTo(e.x + e.chargeDirX * 220, e.y - 16 + e.chargeDirY * 220);
      ctx.stroke();
      ctx.restore();
    }

    if (e.huaiwanSlamPrep > 0) {
      ctx.save();
      ctx.strokeStyle = "#ff2a48";
      ctx.lineWidth = 4;
      ctx.setLineDash([10, 5]);
      ctx.beginPath();
      ctx.moveTo(e.x, e.y - 24);
      ctx.lineTo(e.x + e.slamDirX * 320, e.y - 24 + e.slamDirY * 320);
      ctx.stroke();
      ctx.restore();
    }

    if (e.thanosSnapPrep > 0) {
      ctx.save();
      const prog = 1 - e.thanosSnapPrep / 1.4;
      ctx.fillStyle = `rgba(176, 82, 255, ${0.08 + prog * 0.14})`;
      ctx.beginPath(); ctx.arc(e.x, e.y - 20, 220, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#ffe066";
      ctx.lineWidth = 2;
      ctx.setLineDash([9, 6]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#ffe066";
      ctx.font = "bold 11px Microsoft YaHei, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`🫰 响指蓄力 ${e.thanosSnapPrep.toFixed(1)}s`, e.x, e.y - 88);
      ctx.restore();
    }

    ctx.save();
    ctx.translate(e.x, e.y);

    ctx.fillStyle = e.isHuaiwan ? "rgba(0, 0, 0, 0.72)" : "rgba(0, 0, 0, 0.44)";
    ctx.beginPath(); ctx.ellipse(0, 2, e.r * 0.9, e.r * 0.36, 0, 0, Math.PI * 2); ctx.fill();

    if (e.isHuaiwan) {
      const r = e.r * 1.55 + Math.sin(this.time * 10) * 4;
      ctx.fillStyle = "rgba(10, 4, 16, 0.42)";
      ctx.beginPath(); ctx.arc(0, -e.drawH * 0.44, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#ff2a48";
      ctx.lineWidth = 2.5;
      ctx.stroke();
    } else if (e.isBoss) {
      const r = e.r * 1.38 + Math.sin(this.time * 8) * 4;
      ctx.strokeStyle = e.id === "boss_qinchuan" ? "#9be8ff" : e.phase === 2 ? "#ffe066" : "#ff3b52";
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(0, -e.drawH * 0.42, r, 0, Math.PI * 2); ctx.stroke();
    } else if (e.namedElite) {
      ctx.strokeStyle = e.tagColor;
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(0, -e.drawH * 0.44, e.r * 1.3 + Math.sin(this.time * 9) * 2.5, 0, Math.PI * 2); ctx.stroke();
    } else if (e.mechanic === "reflector" && e.reflectActive) {
      ctx.strokeStyle = "#72f0ff";
      ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(0, -e.drawH * 0.45, e.r * 1.38, 0, Math.PI * 2); ctx.stroke();
    } else if (e.isElite) {
      ctx.strokeStyle = "rgba(255, 92, 54, 0.85)";
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, -e.drawH * 0.45, e.r * 1.24, 0, Math.PI * 2); ctx.stroke();
    }

    const bob = Math.sin(this.time * 10 + e.x * 0.05) * 2.2;
    const flip = e.facing > 0 ? -1 : 1;
    ctx.translate(0, bob);
    ctx.scale(flip, 1);
    ctx.imageSmoothingEnabled = false;

    const sprKey = e.isBoss ? (e.phase === 2 ? e.p2Sprite : e.p1Sprite) : e.sprite;
    const img = assets.get(sprKey);
    const h = e.drawH * (e.isBoss && e.phase === 2 && !e.isHuaiwan ? 1.12 : 1);
    // 零 ctx.filter 受击反馈，彻底消除 Chromium 后期掉帧！
    if (e.hitFlash > 0) ctx.globalAlpha = 0.7;
    if (img) {
      const w = (img.width / img.height) * h;
      ctx.drawImage(img, -w / 2, -h + 4, w, h);
    } else {
      ctx.fillStyle = e.isHuaiwan ? "#110814" : e.namedElite ? e.tagColor : e.isElite ? "#ff9848" : "#e03647";
      ctx.fillRect(-e.r, -h, e.r * 2, h);
    }
    ctx.restore();

    // 命名群友双子精英头顶铭牌 + 醒目血条（Sakura / 波兰！）
    if (e.namedElite) {
      const bw = 54;
      const by = e.y - e.drawH - 14;
      ctx.fillStyle = "rgba(10, 12, 22, 0.85)";
      ctx.fillRect(e.x - bw / 2, by, bw, 6);
      ctx.fillStyle = e.tagColor;
      ctx.fillRect(e.x - bw / 2, by, bw * clamp(e.hp / e.maxHp, 0, 1), 6);
      ctx.font = "bold 11px Microsoft YaHei, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#000";
      ctx.fillText(`★ ${e.shortTag}`, e.x + 1, by - 4);
      ctx.fillStyle = e.tagColor;
      ctx.fillText(`★ ${e.shortTag}`, e.x, by - 5);
    } else if (e.isElite && !e.isBoss && e.hp < e.maxHp) {
      const bw = 42;
      ctx.fillStyle = "rgba(0,0,0,0.7)";
      ctx.fillRect(e.x - bw / 2, e.y - e.drawH - 12, bw, 5);
      ctx.fillStyle = "#ff5b4f";
      ctx.fillRect(e.x - bw / 2, e.y - e.drawH - 12, bw * clamp(e.hp / e.maxHp, 0, 1), 5);
    }
  }

  drawOffscreenIndicator(ctx, target, color, label, W, H, camX, camY) {
    if (!target || target.dead) return;
    const sx = target.x - camX;
    const sy = target.y - camY;
    if (sx > 24 && sx < W - 24 && sy > 24 && sy < H - 24) return;
    const ang = Math.atan2(sy - H / 2, sx - W / 2);
    const ix = clamp(W / 2 + Math.cos(ang) * (W / 2 - 42), 36, W - 36);
    const iy = clamp(H / 2 + Math.sin(ang) * (H / 2 - 48), 72, H - 52);
    ctx.save();
    ctx.translate(ix, iy);
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(0, 0, 19, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#fff8dc"; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = "#0e1017";
    ctx.font = "bold 9.5px Microsoft YaHei, sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(label.slice(0, 6), 0, 1);
    ctx.restore();
  }
}
