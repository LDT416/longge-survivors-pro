// 《卖报纸的小饿龙：无尽清算猎人 Pro》60Hz 高并发地狱弹幕无尽引擎
// 16 武器(Lv.8+超武突破) / 8~10 槽位 / 群友双子精英 Sakura & 波兰 / 漫展弹幕小队 / 透视不挡视野分层

import { assets } from "./assets.js";
import { sound } from "./audio.js";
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
  LONGGE_SHAMELESS_QUOTES,
  MAX_PASSIVE_LV,
  MAX_WEAPON_LV,
  PASSIVES,
  PHASE_BANNERS,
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
    this.vfxOpacity = 0.56; // 默认即清透防遮挡；可一键切换 0.28 超清透弹幕视野！

    this.resetState("default");
  }

  toggleClearVfx() {
    this.vfxOpacity = this.vfxOpacity > 0.4 ? 0.26 : 0.56;
    return this.vfxOpacity <= 0.4;
  }

  resetState(skinId = "default") {
    this.skinDef = CHARACTER_SKINS.find((s) => s.id === skinId) || CHARACTER_SKINS[0];
    this.time = 0;
    this.shake = 0;
    this.flashAlpha = 0;
    this.spawnTimer = 0;
    this.propSpawnTimer = 4.0;
    this.npcSpawnTimer = 24.0;
    this.duoSpawnTimer = 95.0; // 95s 首次迎来群友双子精英 Sakura & 波兰！
    this.ringEventTriggered = false;
    this.nextBannerIdx = 0;
    this.spawnedBossIds = new Set();
    this.activeBosses = [];

    this.endlessMode = false;
    this.endlessCycle = 0;
    this.endlessDualSpawnedForCycle = false;
    this.nextLoopAt = BASE_STAGE_DURATION;
    this.endlessModifiers = [];
    this.judgementTimer = 6.5;
    this.endlessSwarmTimer = 36.0;
    this.npcCountMet = 0;
    this.recruitedEver = false;
    this.maxWeapons = 8;  // 武器槽位上限大提升至 8 槽（黑市可扩至 10 槽！）
    this.maxPassives = 8;
    this._extraDmgBoost = 0;
    this._lastRoastAt = -10;
    this._lastPlayerQuoteAt = -10;

    const baseHp = Math.round(130 * (this.skinDef.mods.hpMult || 1));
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
      regen: 0.42,
      shield: 0,
      shieldTimer: 0,
      level: 1,
      xp: 0,
      xpNeed: 30,
      kills: 0,
      coins: 90,
      mood: "normal",
      moodTimer: 0,
      hitFlash: 0,
      invulnTimer: 0,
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
    this.orbits = [];
    this.domainWaves = [];
    this.blockWalls = [];
    this.thrownBombs = [];
    this.backstabFlashes = [];
    this.flashRings = [];
    this.laserBeams = [];
    this.summons = [];
    this.followers = [];
    this.npcs = [];
    this.gems = [];
    this.pickups = [];
    this.props = [];
    this.obstacles = [];
    this.particles = [];
    this.floatTexts = [];
    this.speechBubbles = []; // 群友 Sakura/波兰 & 漫展小伙伴骂龙 + 龙哥犯贱嘴炮气泡！
    this.afterimages = [];
  }

  startNewRun(skinId = "default") {
    this.resetState(skinId);
    this.running = true;
    this.paused = false;

    for (let i = 0; i < 3; i++) this.spawnPropNearPlayer(290 + i * 130);
    for (let i = 0; i < 6; i++) this.spawnObstacleNearPlayer(260 + Math.random() * 520);
    this.spawnNpcNearPlayer(340);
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

  // ==================== 16 被动属性加成汇总 ====================
  getStats() {
    const ps = this.passives;
    const sm = this.skinDef.mods;
    return {
      maxHp: Math.round(130 * (sm.hpMult || 1) * (1 + (ps.skin || 0) * 0.22 + (ps.powerbank || 0) * 0.12)),
      regen: 0.42 + (ps.skin || 0) * 0.75,
      cdMult: Math.max(0.32, (sm.cdMult || 1) * (1 - (ps.mouth || 0) * 0.1 - (ps.powerbank || 0) * 0.08)),
      bonusProj: ps.keyboard || 0,
      areaMult: (sm.areaMult || 1) * (1 + (ps.oven || 0) * 0.15),
      dmgMult: (sm.dmgMult || 1) * (1 + (ps.heart || 0) * 0.18 + (ps.badge || 0) * 0.1 + (ps.hypocrisy || 0) * 0.14 + (this._extraDmgBoost || 0)),
      moveSpeed: 200 * (sm.spdMult || 1) * (1 + (ps.shoes || 0) * 0.1 + (ps.itabag || 0) * 0.06),
      magnetR: 98 * (1 + (ps.shoes || 0) * 0.28),
      ccMult: 1 + (ps.badge || 0) * 0.25,
      dmgReduce: Math.min(0.45, (ps.sunglass || 0) * 0.08),
      bulletDmgReduce: Math.min(0.48, (ps.hypocrisy || 0) * 0.1),
      invulnBonus: (ps.sunglass || 0) * 0.05,
      greedMult: (sm.greedMult || 1) * (1 + (ps.glove || 0) * 0.25 + (ps.itabag || 0) * 0.16),
      critChance: 0.14 + (sm.critBonus || 0) + (ps.glove || 0) * 0.05 + (ps.filter || 0) * 0.06,
      critMult: 1.65 + (ps.cloak || 0) * 0.24,
      projSpdMult: 1 + (ps.filter || 0) * 0.18,
      dashMaxCd: Math.max(1.2, 2.8 * (sm.dashCdMult || 1) * Math.pow(0.88, ps.mask || 0)),
      xpMult: (sm.xpMult || 1) * (1 + (ps.handbook || 0) * 0.16 + (ps.itabag || 0) * 0.16),
      minionDmgMult: 1 + (ps.handbook || 0) * 0.26,
    };
  }

  getCurrentStage() {
    if (this.endlessMode) {
      const idx = (3 + this.endlessCycle) % STAGES.length;
      return STAGES[idx];
    }
    if (this.time < 105) return STAGES[0];
    if (this.time < 195) return STAGES[1];
    if (this.time < 280) return STAGES[2];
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
            tag: `★ 超武突破 (上限突破)`,
            desc: `该超武伤害永久 +20%，攻击冷却 -6%，专斩后期霸体群友与无尽双 Boss！`,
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

  // ==================== 龙小弟 NPC 系统（无强制反水死亡机制，死亡结局才倒戈！） ====================
  spawnNpcNearPlayer(dist = 360) {
    const ang = Math.random() * Math.PI * 2;
    this.npcs.push({
      x: this.player.x + Math.cos(ang) * dist,
      y: this.player.y + Math.sin(ang) * dist,
      r: 22,
      bob: Math.random() * 6,
      life: 48,
    });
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
          label: canRecruit ? "🤝 画饼招募随行护卫（-140 昧心钱）" : "🤝 给随行小弟打鸡血（-120 昧心钱）",
          desc: canRecruit
            ? `招募 1 名永久随行龙小弟（当前 ${this.followers.length}/3）：自动吸钞票、发弹弓、危急替挡致命伤！`
            : "全随行龙小弟攻速与弹弓伤害永久 +30%！",
          disabled: this.player.coins < (canRecruit ? 140 : 120),
        },
        {
          id: "slot",
          label: canExpandSlot ? `🛒 黑心黑市：武器&被动上限 +1 槽（-240 钱）` : "🛒 黑心黑市：全武器伤害 +16%（-200 钱）",
          desc: canExpandSlot
            ? `把装备上限扩充至 ${this.maxWeapons + 1} 武器 + ${this.maxPassives + 1} 被动（最高 10 槽无尽神装！）`
            : "后期地狱增伤 +16% 并立刻恢复 45% 血量！",
          disabled: this.player.coins < (canExpandSlot ? 240 : 200),
        },
        {
          id: "freeload",
          label: "😏 嘴硬吹牛白嫖（免费）",
          desc: "洋洋得意表示“我又没犯罪”，顺手白嫖 +140 经验与 +70 昧心钱。",
        },
      ],
    });
  }

  resolveNpcChoice(optionId) {
    const p = this.player;
    let triggeredSubModal = false;
    if (optionId === "recruit") {
      if (this.followers.length < 3 && p.coins >= 140) {
        p.coins -= 140;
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
      } else if (p.coins >= 120) {
        p.coins -= 120;
        this.followers.forEach((f) => (f.dmgBoost *= 1.3));
        this.addFloatText(p.x, p.y - 60, "🧢 小弟狂热加成 +30%！", "#ffe066", true);
      }
    } else if (optionId === "slot") {
      if (this.maxWeapons < 10 && p.coins >= 240) {
        p.coins -= 240;
        this.maxWeapons++;
        this.maxPassives++;
        this.addFloatText(p.x, p.y - 60, `🔓 槽位突破至 ${this.maxWeapons} 格！`, "#ffe066", true);
      } else if (p.coins >= 200) {
        p.coins -= 200;
        this._extraDmgBoost = (this._extraDmgBoost || 0) + 0.16;
        p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * 0.45));
        this.addFloatText(p.x, p.y - 60, "🔥 黑市伤害 +16% & 回血！", "#ff8c66", true);
      }
    } else if (optionId === "freeload") {
      triggeredSubModal = this.gainXp(140);
      p.coins += 70;
      this.addFloatText(p.x, p.y - 54, "😏 嘴硬白嫖 +140XP", "#7ce0ff");
    }
    if (!triggeredSubModal) this.paused = false;
    this.emitHud();
    return triggeredSubModal;
  }

  // ==================== 无尽清算轮回决策（无警察，写实无赖结局！） ====================
  chooseMilestoneDecision(enterEndless) {
    if (!enterEndless) {
      this.running = false;
      sound.stopBgm();
      sound.playChestOpen(true);
      const ending = this.resolveEnding(true);
      this.cb.onVictory?.(this.getRunSummary(true, ending));
      return;
    }

    this.endlessMode = true;
    this.endlessCycle++;
    this.endlessDualSpawnedForCycle = false;
    this.nextLoopAt = this.time + 115;
    const availMods = ENDLESS_MODIFIERS.filter((m) => !this.endlessModifiers.includes(m.id));
    const nextMod = availMods.length > 0
      ? availMods[Math.floor(Math.random() * availMods.length)]
      : ENDLESS_MODIFIERS[Math.floor(Math.random() * ENDLESS_MODIFIERS.length)];
    if (!this.endlessModifiers.includes(nextMod.id)) {
      this.endlessModifiers.push(nextMod.id);
    }

    this.player.hp = Math.min(this.player.maxHp, this.player.hp + Math.round(this.player.maxHp * 0.55));
    this.player.invulnTimer = 2.0;
    this.paused = false;
    sound.startBgm("endless");
    this.pickups.push({ x: this.player.x + 48, y: this.player.y, kind: "chest", bob: 0 });
    this.cb.onToast?.(
      `🔥 无尽弹幕地狱第 ${this.endlessCycle} 轮开启！`,
      `新增词条【${nextMod.label}】：${nextMod.desc}`,
      5.5
    );
    this.triggerPlayerShamelessQuote(true);
    this.emitHud();
  }

  resolveEnding(victory) {
    if (!victory) {
      if (this.endlessMode) return ENDINGS.death_endless;
      // 只有龙哥战死后，如果本局曾招募/遇见过龙小弟，才触发【龙小弟觉醒倒戈】结局！
      if (this.recruitedEver || this.npcCountMet >= 2) return ENDINGS.death_betrayal;
      if (this.weapons.qqdomain || this.weapons.blockwall) return ENDINGS.death_island;
      return ENDINGS.death_wheel;
    }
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

  spawnParticles(x, y, color, count = 8, speed = 180) {
    if (this.particles.length > 220) return;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (0.3 + Math.random() * 0.75) * speed;
      this.particles.push({
        x, y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 2.5 + Math.random() * 3.5,
        color,
        life: 0.22 + Math.random() * 0.24,
        maxLife: 0.46,
      });
    }
  }

  addFloatText(x, y, text, color = "#fff", big = false) {
    if (this.floatTexts.length > 48) this.floatTexts.shift();
    this.floatTexts.push({ x, y, text, color, big, vy: -46, life: 0.72, maxLife: 0.72 });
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
      p.xpNeed = Math.round(30 + p.level * 22 + Math.pow(p.level, 1.36) * 5.8);
      this.paused = true;
      this.clearInput();
      sound.playLevelUp();
      this.cb.onLevelUp?.(this.buildUpgradeChoices(), p.level);
      return true;
    }
    return false;
  }

  // ==================== 主循环更新 ====================
  update(dt) {
    if (!this.running || this.paused) return;

    this.time += dt;
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 28);
    if (this.flashAlpha > 0) this.flashAlpha = Math.max(0, this.flashAlpha - dt * 2.2);

    this.updateWaveDirector(dt);
    if (!this.running || this.paused) return;
    this.updatePlayer(dt);
    if (!this.running || this.paused) return;
    this.updateFollowers(dt);
    updateAllWeapons(this, dt);
    if (!this.running || this.paused) return;
    this.updateEnemies(dt);
    if (!this.running || this.paused) return;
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

    // 175s 债主 + 漫展联合 30 人死亡包围环
    if (!this.ringEventTriggered && this.time >= 175) {
      this.ringEventTriggered = true;
      sound.playBossWarn();
      const count = 30;
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2;
        const k = i % 3 === 0 ? "cos_coser" : i % 3 === 1 ? "cos_photog" : "creditor";
        this.spawnEnemy(k, this.player.x + Math.cos(ang) * 405, this.player.y + Math.sin(ang) * 405, 0.95, i % 6 === 0);
      }
    }

    // 第 1 轮 3 位定时大 Boss
    if (!this.endlessMode) {
      for (const bdef of BOSS_DEFS.slice(0, 3)) {
        if (this.time >= bdef.spawnTime && !this.spawnedBossIds.has(bdef.id)) {
          this.spawnedBossIds.add(bdef.id);
          this.spawnBoss(bdef, 1);
        }
      }
    } else {
      // 无尽地狱：每轮末双 Boss + 增援 Sakura/波兰！
      if (this.time >= this.nextLoopAt && this.activeBosses.length === 0 && !this.endlessDualSpawnedForCycle) {
        this.endlessDualSpawnedForCycle = true;
        const scale = Math.pow(1.68, this.endlessCycle);
        this.spawnBoss(BOSS_DEFS[3], scale);
        this.spawnBoss(BOSS_DEFS[4], scale * 1.08);
        this.cb.onToast?.(
          `💀 无尽双 Boss 降临 (第 ${this.endlessCycle} 轮)！`,
          "【虚伪心魔】与【终极清算天平使】联手弹幕封锁全场！",
          5.5
        );
      }

      if (this.endlessModifiers.includes("judgement")) {
        this.judgementTimer -= dt;
        if (this.judgementTimer <= 0) {
          this.judgementTimer = Math.max(2.2, 4.6 - this.endlessCycle * 0.45);
          for (let i = 0; i < 4; i++) {
            const a = Math.random() * Math.PI * 2;
            const d = i === 0 ? 18 : 90 + Math.random() * 145;
            this.bossBeams.push({
              x: this.player.x + Math.cos(a) * d,
              y: this.player.y + Math.sin(a) * d,
              r: 58,
              warn: 0.9,
              active: 0.35,
              hit: false,
            });
          }
        }
      }

      if (this.endlessModifiers.includes("swarm")) {
        this.endlessSwarmTimer -= dt;
        if (this.endlessSwarmTimer <= 0) {
          this.endlessSwarmTimer = 38;
          sound.playBossWarn();
          for (let i = 0; i < 36; i++) {
            const a = (i / 36) * Math.PI * 2;
            const k = i % 4 === 0 ? "cos_vendor" : i % 4 === 1 ? "cos_coser" : i % 4 === 2 ? "bestie" : "creditor";
            this.spawnEnemy(k, this.player.x + Math.cos(a) * 415, this.player.y + Math.sin(a) * 415, 1.05, i % 7 === 0);
          }
          this.cb.onToast?.("⚠️ 怨念弹幕死亡合围！", "36 名漫展与债主追兵四面收紧，准备突围！", 4.0);
        }
      }
    }

    // 大幅强化的后期怪物密度 + 精英概率
    this.spawnTimer -= dt;
    const baseCap = this.time < 55 ? 52 : this.time < 135 ? 98 : 148;
    const cap = this.endlessMode ? Math.min(210, 155 + this.endlessCycle * 18) : baseCap;
    const interval = this.endlessMode
      ? Math.max(0.12, 0.2 - this.endlessCycle * 0.02)
      : this.time < 45 ? 0.56 : this.time < 120 ? 0.34 : 0.21;

    if (this.spawnTimer <= 0 && this.enemies.length < cap) {
      this.spawnTimer = interval;
      const batch = this.endlessMode ? 6 : this.time < 55 ? 2 : this.time < 150 ? 4 : 5;
      const eliteChance = this.endlessMode
        ? Math.min(0.4, 0.2 + this.endlessCycle * 0.05 + (this.endlessModifiers.includes("armor") ? 0.08 : 0))
        : this.time > 140 ? 0.16 : this.time > 50 ? 0.06 : 0;

      for (let i = 0; i < batch; i++) {
        const kind = this.pickEnemyKindForTime(this.time);
        this.spawnEnemy(kind, null, null, 1, Math.random() < eliteChance);
      }
    }

    this.propSpawnTimer -= dt;
    if (this.propSpawnTimer <= 0 && this.props.length < 5) {
      this.propSpawnTimer = 10.5;
      this.spawnPropNearPlayer(420 + Math.random() * 240);
      if (this.obstacles.length < 14) this.spawnObstacleNearPlayer(540 + Math.random() * 240);
    }

    this.npcSpawnTimer -= dt;
    if (this.npcSpawnTimer <= 0 && this.npcs.length < 1) {
      this.npcSpawnTimer = 34;
      this.spawnNpcNearPlayer(380 + Math.random() * 140);
      this.cb.onToast?.("🧢 地图出现「龙小弟」NPC！", "顺着青色雷达箭头过去，可招募随行或扩充 10 格装备槽位！", 3.8);
    }
  }

  pickEnemyKindForTime(t) {
    const r = Math.random();
    if (t < 55) return r < 0.42 ? "colleague_m" : r < 0.78 ? "colleague_f" : "classmate";
    if (t < 115) {
      if (r < 0.22) return "cos_photog";
      if (r < 0.46) return "colleague_f";
      if (r < 0.72) return "classmate";
      return "creditor";
    }
    if (t < 195 && !this.endlessMode) {
      // 中期引入大量漫展弹幕怪 + 远程前挚友！
      if (r < 0.19) return "cos_photog";
      if (r < 0.37) return "cos_coser";
      if (r < 0.51) return "cos_vendor";
      if (r < 0.68) return "exfriend";
      if (r < 0.85) return "creditor";
      return "bestie";
    }
    // 后期 & 无尽地狱：高密度漫展弹幕团 + 冲锋闺蜜 + 重盾卫！
    if (r < 0.17) return "cos_photog";
    if (r < 0.34) return "cos_coser";
    if (r < 0.49) return "cos_vendor";
    if (r < 0.65) return "bestie";
    if (r < 0.80) return "guard";
    if (r < 0.90) return "exfriend";
    return "creditor";
  }

  spawnEnemy(kind, forcedX = null, forcedY = null, hpScale = 1, isElite = false) {
    const spec = ENEMY_TYPES[kind] || ENEMY_TYPES.colleague_m;
    const ang = Math.random() * Math.PI * 2;
    const dist = Math.max(this.viewW, this.viewH) * 0.56 + 70 + Math.random() * 90;
    const x = forcedX ?? this.player.x + Math.cos(ang) * dist;
    const y = forcedY ?? this.player.y + Math.sin(ang) * dist;

    // 显著强化的后期怪物指数成长曲线（告别后期站桩无聊！）
    const lateSurge = this.time > 140 ? Math.pow((this.time - 140) / 130, 1.6) : 0;
    const endlessHpMult = this.endlessMode ? Math.pow(1.75, this.endlessCycle) : 1;
    const endlessDmgMult = this.endlessMode ? Math.pow(1.28, this.endlessCycle) : 1;
    const namedElite = !!spec.namedElite;
    const eliteFlag = isElite || namedElite;
    const eliteHpMult = namedElite ? 1.85 : isElite ? 4.8 : 1;
    const timeMult = (1 + this.time / 95 + lateSurge) * endlessHpMult * hpScale * eliteHpMult;

    const hasteBonus = this.endlessModifiers.includes("haste") ? 1.25 : 1;
    const speedScale = (1 + Math.min(0.76, this.time / 520 + this.endlessCycle * 0.16)) * hasteBonus;

    const enemy = {
      kind,
      sprite: spec.sprite,
      label: spec.namedElite ? spec.label : isElite ? `红眼·${spec.label}` : spec.label,
      shortTag: spec.shortTag || "",
      tagColor: spec.tagColor || "#ff8c66",
      roastKey: spec.roastKey || "",
      roastCd: 1.5 + Math.random() * 3.5,
      x,
      y,
      vx: 0,
      vy: 0,
      kbx: 0,
      kby: 0,
      r: Math.round(spec.r * (!namedElite && isElite ? 1.28 : 1)),
      drawH: Math.round(spec.drawH * (!namedElite && isElite ? 1.32 : 1)),
      hp: Math.round(spec.hp * timeMult),
      maxHp: Math.round(spec.hp * timeMult),
      dmg: Math.round(spec.dmg * (1 + this.time / 320) * endlessDmgMult * (!namedElite && isElite ? 1.45 : 1)),
      speed: spec.speed * speedScale * (!namedElite && isElite ? 1.15 : 1),
      xp: Math.round(spec.xp * (!namedElite && isElite ? 4.5 : 1)),
      ranged: !!spec.ranged || (isElite && Math.random() < 0.4),
      bulletPattern: spec.bulletPattern || "fan3",
      projSprite: spec.projSprite || "proj_alert",
      spiralPhase: Math.random() * 6,
      charger: !!spec.charger || isElite,
      shieldFront: !!spec.shieldFront,
      isElite: eliteFlag,
      namedElite,
      chargeCd: 3.2 + Math.random() * 2.2,
      chargePrep: 0,
      chargeRun: 0,
      chargeDirX: 0,
      chargeDirY: 0,
      shootCd: 1.4 + Math.random() * 1.4,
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

  spawnBoss(bdef, cycleScale = 1) {
    const ang = Math.random() * Math.PI * 2;
    const dist = Math.min(this.viewW, this.viewH) * 0.46 + 130;
    const hp = Math.round(bdef.hp * cycleScale);
    const dmg = Math.round(bdef.dmg * (1 + this.endlessCycle * 0.25));
    const boss = {
      kind: bdef.id,
      id: bdef.id,
      name: this.endlessMode ? `[无尽Lv.${this.endlessCycle}] ${bdef.name}` : bdef.name,
      subtitle: bdef.subtitle,
      p1Sprite: bdef.p1Sprite,
      p2Sprite: bdef.p2Sprite,
      isMilestoneFinal: !!bdef.isMilestoneFinal && !this.endlessMode,
      isBoss: true,
      phase: 1,
      x: this.player.x + Math.cos(ang) * dist,
      y: this.player.y + Math.sin(ang) * dist,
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
      skillTimer: 2.0,
      summonTimer: 7.0,
      dead: false,
    };
    this.enemies.push(boss);
    this.activeBosses.push(boss);
    sound.playBossWarn();
    if (!this.endlessMode && bdef.isMilestoneFinal) sound.startBgm("boss");
    this.shake = 12;
    this.cb.onToast?.(`⚠️ ${boss.name} 降临！`, bdef.quote, 5.2);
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
      if (distSq(p.x, p.y, npc.x, npc.y) < 54 * 54) {
        this.npcs.splice(i, 1);
        this.triggerNpcInteraction();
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
    const st = this.getStats();
    let dmg = Math.max(1, Math.round(rawDmg * (1 - st.dmgReduce) * (isBullet ? 1 - st.bulletDmgReduce : 1)));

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
      p.dead = true;
      p.mood = "defeated";
      this.running = false;
      sound.playDeath();
      const ending = this.resolveEnding(false);
      this.cb.onGameOver?.(this.getRunSummary(false, ending));
    }
  }

  // ==================== 战斗命中与掉落 ====================
  spawnSlash(x, y, a0, a1, r, dmg, weaponId, evolved) {
    this.slashes.push({ x, y, a0, a1, r, evolved, life: 0.2, maxLife: 0.2 });
    let hitAny = 0;
    for (const e of this.enemies) {
      if (e.dead) continue;
      if (distSq(x, y, e.x, e.y - 18) <= (r + e.r) * (r + e.r)) {
        if (!evolved) {
          const ang = Math.atan2(e.y - 18 - y, e.x - x);
          const mid = (a0 + a1) / 2;
          let diff = ang - mid;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          if (Math.abs(diff) > (a1 - a0) / 2 + 0.35) continue;
        }
        this.hitEnemy(e, dmg, weaponId, evolved ? 220 : 180);
        hitAny++;
      }
    }
    this.hitPropsInCircle(x, y, r, dmg);
    if (evolved && hitAny > 0) {
      const heal = Math.min(5, Math.ceil(hitAny * 0.65));
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + heal);
    }
  }

  damageInCircle(x, y, r, dmg, weaponId, kb = 100, perEnemyCd = 0) {
    const r2 = r * r;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const rad = r + e.r;
      if (distSq(x, y, e.x, e.y - 14) <= rad * rad) {
        if (perEnemyCd > 0) {
          const key = `_cd_${weaponId}`;
          if ((e[key] || 0) > this.time) continue;
          e[key] = this.time + perEnemyCd;
        }
        this.hitEnemy(e, dmg, weaponId, kb);
      }
    }
    this.hitPropsInCircle(x, y, Math.sqrt(r2), dmg);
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
    this.spawnParticles(pr.x, pr.y - 16, "#ffd270", 14, 210);
    const roll = Math.random();
    let kind = "coffee";
    if (roll < 0.32) kind = "coffee";
    else if (roll < 0.56) kind = "magnet";
    else if (roll < 0.76) kind = "bomb";
    else if (roll < 0.90) kind = "bag";
    else kind = "snack";
    this.pickups.push({ x: pr.x, y: pr.y, kind, bob: Math.random() * 6 });
  }

  hitEnemy(e, dmg, weaponId, kb = 120, forceCrit = false) {
    if (e.dead) return;
    const st = this.getStats();
    const crit = forceCrit || Math.random() < st.critChance;
    let finalDmg = crit ? Math.round(dmg * st.critMult) : dmg;

    if (e.shieldFront && !forceCrit) {
      const fromDir = Math.sign(this.player.x - e.x) || 1;
      if (fromDir === e.facing) finalDmg = Math.max(1, Math.round(finalDmg * 0.52));
    }

    e.hp -= finalDmg;
    e.hitFlash = 0.11;
    this.damageByWeapon[weaponId] = (this.damageByWeapon[weaponId] || 0) + finalDmg;
    sound.playHit();

    if (!e.isBoss && kb > 0) {
      const kbFactor = e.namedElite ? 0.12 : e.isElite ? (this.endlessModifiers.includes("armor") ? 0.12 : 0.22) : 1;
      const ang = Math.atan2(e.y - this.player.y, e.x - this.player.x);
      e.kbx = Math.cos(ang) * kb * kbFactor;
      e.kby = Math.sin(ang) * kb * kbFactor;
    }

    if (crit || e.isBoss || e.isElite || Math.random() < 0.28) {
      this.addFloatText(e.x, e.y - e.drawH * 0.7, crit ? `${finalDmg}!` : `${finalDmg}`, crit ? "#ffe066" : "#fff2dc", crit);
    }

    if (e.hp <= 0) this.killEnemy(e);
  }

  killEnemy(e) {
    if (e.dead) return;
    e.dead = true;
    this.player.kills++;
    this.spawnParticles(e.x, e.y - 18, e.isBoss ? "#ffe066" : e.namedElite ? e.tagColor : e.isElite ? "#ff9848" : "#ff4d61", e.isBoss ? 34 : e.isElite ? 14 : 7, e.isBoss ? 300 : 170);

    if (e.isBoss) {
      this.activeBosses = this.activeBosses.filter((b) => b !== e && !b.dead);
      this.shake = 14;
      if ((e.isMilestoneFinal && !this.endlessMode) || (this.endlessMode && this.endlessDualSpawnedForCycle && this.activeBosses.length === 0)) {
        this.endlessDualSpawnedForCycle = false;
        this.paused = true;
        this.clearInput();
        this.flashAlpha = 0.6;
        sound.playChestOpen(true);
        this.cb.onMilestoneChoice?.(this.getRunSummary(true), this.endlessCycle);
      } else {
        this.pickups.push({ x: e.x, y: e.y, kind: "chest", bob: 0 });
        this.cb.onToast?.(`🏆 击败 ${e.name}！`, "掉落了【黄金清算宝箱】！快去捡起进化超武！", 4.2);
        this.triggerPlayerShamelessQuote();
      }
    } else {
      const tier = e.xp >= 32 ? 2 : e.xp >= 18 ? 1 : 0;
      this.gems.push({ x: e.x, y: e.y, xp: e.xp, tier, magnetized: false });
      if (e.namedElite) {
        this.pickups.push({ x: e.x, y: e.y, kind: Math.random() < 0.55 ? "chest" : "coffee", bob: 0 });
        this.cb.onToast?.(`💥 击退了 ${e.label}！`, "掉落高阶战利品！但另一波群友弹幕正在赶来！", 3.6);
      } else if (e.isElite && Math.random() < 0.35) {
        this.pickups.push({ x: e.x + 16, y: e.y, kind: Math.random() < 0.45 ? "coffee" : "bag", bob: 0 });
      }
      if (this.gems.length > 280) {
        const oldest = this.gems.shift();
        this.gems[0].xp += oldest.xp;
      }
    }
  }

  findNearestEnemies(x, y, limit = 1, preferRangedOrElite = false) {
    return this.enemies
      .filter((e) => !e.dead && distSq(x, y, e.x, e.y) < 660 * 660)
      .sort((a, b) => {
        if (preferRangedOrElite) {
          const pa = (a.namedElite ? 3 : a.ranged ? 2 : a.isElite ? 1 : 0);
          const pb = (b.namedElite ? 3 : b.ranged ? 2 : b.isElite ? 1 : 0);
          if (pa !== pb) return pb - pa;
        }
        return distSq(x, y, a.x, a.y) - distSq(x, y, b.x, b.y);
      })
      .slice(0, limit);
  }

  // ==================== 敌人 + Sakura/波兰 & 漫展弹幕 AI ====================
  fireEnemyBulletPattern(e, dx, dy, d) {
    const barrage = this.endlessModifiers.includes("barrage") || this.time > 210;
    const baseA = Math.atan2(dy, dx);
    const pat = e.bulletPattern || "fan3";
    const spr = e.projSprite || "proj_alert";
    const spdBoost = barrage ? 1.22 : 1;

    if (pat === "sakura_burst") {
      // Sakura：5~7发樱红高速正义嘴炮扇形连射（精英高能弹不可被常规技能一键消弹！）
      const n = barrage ? 7 : 5;
      for (let i = 0; i < n; i++) {
        const a = baseA + (i - (n - 1) / 2) * 0.17;
        const spd = 275 * spdBoost;
        this.enemyProjs.push({ x: e.x, y: e.y - 28, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, r: 9.5, dmg: e.dmg, kind: "sakura", sprite: "proj_sakura", eliteBullet: true, life: 3.1 });
      }
    } else if (pat === "poland_ring") {
      // 波兰：8~12发红白密集压迫环形弹幕（精英高能弹！）
      const n = barrage ? 12 : 8;
      for (let i = 0; i < n; i++) {
        const a = baseA + (i / n) * Math.PI * 2;
        const spd = 240 * spdBoost;
        this.enemyProjs.push({ x: e.x, y: e.y - 28, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, r: 9.5, dmg: e.dmg, kind: "alert", sprite: "proj_alert", eliteBullet: true, life: 3.2 });
      }
    } else if (pat === "flash_fan") {
      // 漫展摄影师：3~5向白金闪光曝光扇形弹！
      const n = barrage ? 5 : 3;
      for (let i = 0; i < n; i++) {
        const a = baseA + (i - (n - 1) / 2) * 0.21;
        const spd = 265 * spdBoost;
        this.enemyProjs.push({ x: e.x, y: e.y - 22, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, r: 8.5, dmg: e.dmg, kind: "flash", sprite: "proj_flash", life: 2.9 });
      }
    } else if (pat === "star_spiral") {
      // 漫展 Coser：4~6发青紫旋转星光螺旋弹！
      const n = barrage ? 6 : 4;
      e.spiralPhase = (e.spiralPhase || 0) + 0.45;
      for (let i = 0; i < n; i++) {
        const a = e.spiralPhase + (i / n) * Math.PI * 2;
        const spd = 215 * spdBoost;
        this.enemyProjs.push({ x: e.x, y: e.y - 22, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, r: 8.5, dmg: e.dmg, kind: "star", sprite: "proj_star", life: 3.1 });
      }
    } else if (pat === "cross4") {
      // 漫展摊主：交叉红叉封位弹幕阵！
      const n = barrage ? 8 : 4;
      for (let i = 0; i < n; i++) {
        const a = baseA + (i / n) * Math.PI * 2;
        const spd = 225 * spdBoost;
        this.enemyProjs.push({ x: e.x, y: e.y - 22, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, r: 9, dmg: e.dmg, kind: "alert", sprite: "proj_alert", life: 3.0 });
      }
    } else {
      const shots = barrage || e.isElite ? 3 : 1;
      for (let i = 0; i < shots; i++) {
        const a = baseA + (i - (shots - 1) / 2) * 0.22;
        const spd = 240 * spdBoost;
        this.enemyProjs.push({ x: e.x, y: e.y - 20, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, r: 8, dmg: e.dmg, kind: "brick", sprite: spr, life: 2.7 });
      }
    }
  }

  updateEnemies(dt) {
    const p = this.player;
    const cell = 64;
    const grid = new Map();

    for (const e of this.enemies) {
      if (e.dead) continue;
      const gx = Math.floor(e.x / cell);
      const gy = Math.floor(e.y / cell);
      const k = `${gx},${gy}`;
      let list = grid.get(k);
      if (!list) { list = []; grid.set(k, list); }
      list.push(e);
    }

    for (const e of this.enemies) {
      if (e.dead) continue;
      if (e.hitFlash > 0) e.hitFlash -= dt;
      if (e.slowTimer > 0) e.slowTimer -= dt;
      if (e.stunTimer > 0) {
        e.stunTimer -= dt;
        e.x += e.kbx * dt;
        e.y += e.kby * dt;
        e.kbx *= Math.pow(0.01, dt);
        e.kby *= Math.pow(0.01, dt);
        continue;
      }

      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const d = Math.hypot(dx, dy) || 1;

      if (!e.isBoss && !e.namedElite && d > Math.max(this.viewW, this.viewH) * 0.94 + 260) {
        const ang = Math.atan2(p.vy, p.vx) + (Math.random() - 0.5) * 1.9;
        const rd = Math.max(this.viewW, this.viewH) * 0.56 + 60;
        e.x = p.x + Math.cos(ang) * rd;
        e.y = p.y + Math.sin(ang) * rd;
        continue;
      }

      // 靠近骂龙气泡触发（Sakura / 波兰 / 漫展小伙伴！）
      if (e.roastKey && d < 350) {
        e.roastCd -= dt;
        if (e.roastCd <= 0 && this.time - this._lastRoastAt > 2.4) {
          this._lastRoastAt = this.time;
          e.roastCd = e.namedElite ? 5.5 : 9.0;
          const lines = ENEMY_ROAST_LINES[e.roastKey];
          if (lines && lines.length > 0) {
            const txt = lines[Math.floor(Math.random() * lines.length)];
            const border = e.kind === "sakura" ? "#ff8cc6" : e.kind === "poland" ? "#ff5c6c" : "#7ce0ff";
            this.addSpeechBubble(e, txt, "rgba(24, 14, 28, 0.92)", border, 2.8);
          }
        }
      }

      if (e.charger && !e.isBoss) {
        if (e.chargePrep > 0) {
          e.chargePrep -= dt;
          if (e.chargePrep <= 0) e.chargeRun = 0.42;
          continue;
        }
        if (e.chargeRun > 0) {
          e.chargeRun -= dt;
          e.x += e.chargeDirX * e.speed * 2.75 * dt;
          e.y += e.chargeDirY * e.speed * 2.75 * dt;
          if (distSq(e.x, e.y, p.x, p.y) < (e.r + p.r - 2) ** 2) this.damagePlayer(e.dmg);
          continue;
        }
        e.chargeCd -= dt;
        if (e.chargeCd <= 0 && d < 330 && d > 95) {
          e.chargeCd = e.namedElite ? 4.2 : 5.0 + Math.random() * 2.0;
          e.chargePrep = 0.45;
          e.chargeDirX = dx / d;
          e.chargeDirY = dy / d;
          continue;
        }
      }

      const spd = e.speed * (e.slowTimer > 0 ? 0.52 : 1);
      // 远程漫展弹幕怪在合适距离会略微放缓保持射程封位！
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
        for (let oy = -1; oy <= 1; oy++) {
          const bucket = grid.get(`${gx + ox},${gy + oy}`);
          if (!bucket) continue;
          for (const other of bucket) {
            if (other === e || other.dead) continue;
            const sdx = e.x - other.x;
            const sdy = e.y - other.y;
            const minD = e.r + other.r;
            const d2 = sdx * sdx + sdy * sdy;
            if (d2 > 0.01 && d2 < minD * minD) {
              const dist = Math.sqrt(d2);
              const f = (minD - dist) * 4.5;
              pushX += (sdx / dist) * f;
              pushY += (sdy / dist) * f;
            }
          }
        }
      }

      e.x += (e.vx + pushX) * dt;
      e.y += (e.vy + pushY) * dt;

      // 弹幕发射（Sakura / 波兰 / 漫展小分队 / 前挚友！）
      if (e.ranged && d < 460 && d > 70) {
        e.shootCd -= dt;
        if (e.shootCd <= 0 && this.enemyProjs.length < 180) {
          const barrage = this.endlessModifiers.includes("barrage");
          e.shootCd = e.namedElite ? (barrage ? 1.8 : 2.3) : (barrage ? 2.0 : 2.8);
          this.fireEnemyBulletPattern(e, dx, dy, d);
        }
      }

      if (e.isBoss) this.tickBossSkills(e, dx, dy, d, dt);

      if (d < e.r + p.r - 3) {
        this.damagePlayer(e.dmg);
      }
    }

    this.enemies = this.enemies.filter((e) => !e.dead);
  }

  tickBossSkills(b, dx, dy, d, dt) {
    if (b.phase === 1 && b.hp <= b.maxHp * 0.55) {
      b.phase = 2;
      b.speed *= 1.18;
      this.shake = 12;
      sound.playBossWarn();
      this.spawnParticles(b.x, b.y - 30, "#ffe066", 28, 280);
      if (b.id === "boss3") {
        this.cb.onToast?.("前对象·二阶段觉醒！", "“姐妹们、漫展同好和群友全员合围！把虚伪造谣者锁死在血月之下！”", 4.5);
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          const k = i % 3 === 0 ? "cos_coser" : i % 3 === 1 ? "bestie" : "guard";
          this.spawnEnemy(k, this.player.x + Math.cos(a) * 330, this.player.y + Math.sin(a) * 330, 0.82, i % 5 === 0);
        }
      } else {
        this.cb.onToast?.(`${b.name} 暴走二阶段！`, "弹幕密度与移速全面狂暴！", 3.5);
      }
    }

    b.skillTimer -= dt;
    if (b.skillTimer <= 0) {
      b.skillTimer = b.phase === 2 ? 2.0 : 3.0;
      const n = b.id === "boss5" ? 16 : b.id === "boss4" ? 14 : b.id === "boss3" ? (b.phase === 2 ? 14 : 9) : b.id === "boss2" ? (b.phase === 2 ? 11 : 7) : 6;
      const baseA = Math.atan2(dy, dx);
      for (let i = 0; i < n; i++) {
        const a = b.id === "boss1" ? baseA + (i - (n - 1) / 2) * 0.22 : (i / n) * Math.PI * 2 + baseA;
        const spd = b.id === "boss4" || b.id === "boss5" ? 295 : b.id === "boss3" ? 270 : 240;
        this.enemyProjs.push({
          x: b.x,
          y: b.y - 28,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          r: b.id === "boss2" || b.id === "boss5" ? 11 : 9.5,
          dmg: Math.round(b.dmg * 0.8),
          kind: b.id === "boss3" || b.id === "boss5" ? "star" : b.id === "boss2" ? "alert" : "flash",
          sprite: b.id === "boss3" || b.id === "boss5" ? "proj_star" : b.id === "boss2" ? "proj_alert" : "proj_flash",
          eliteBullet: true,
          life: 3.4,
        });
      }

      if ((b.id === "boss3" && b.phase === 2) || b.id === "boss5" || b.id === "boss4") {
        const beamCount = b.id === "boss5" ? 5 : 3;
        for (let i = 0; i < beamCount; i++) {
          const a = Math.random() * Math.PI * 2;
          const dist = i === 0 ? 18 : 95 + Math.random() * 105;
          this.bossBeams.push({
            x: this.player.x + Math.cos(a) * dist,
            y: this.player.y + Math.sin(a) * dist,
            r: 56,
            warn: 0.95,
            active: 0.35,
            hit: false,
          });
        }
      }
    }

    if ((b.id === "boss3" && b.phase === 2) || b.id === "boss4") {
      b.summonTimer -= dt;
      if (b.summonTimer <= 0 && this.enemies.length < 150) {
        b.summonTimer = 8.5;
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const k = i % 3 === 0 ? "cos_photog" : i % 3 === 1 ? "bestie" : "guard";
          this.spawnEnemy(k, this.player.x + Math.cos(a) * 360, this.player.y + Math.sin(a) * 360, 0.78, i === 0);
        }
      }
    }
  }

  // ==================== 投射物（含假发刃弹射 & 漫展通票曲线）、炸弹与随从 ====================
  updateProjectiles(dt) {
    for (const pr of this.projectiles) {
      pr.life -= dt;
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

      for (const e of this.enemies) {
        if (e.dead) continue;
        if (distSq(pr.x, pr.y, e.x, e.y - 16) <= (pr.r + e.r) * (pr.r + e.r)) {
          if (pr.boomerang) {
            if ((pr.hitCooldowns.get(e) || 0) > this.time) continue;
            pr.hitCooldowns.set(e, this.time + 0.24);
            this.hitEnemy(e, pr.dmg, pr.weaponId, 110);
          } else if (pr.bouncing) {
            if (pr.hitSet.has(e)) continue;
            pr.hitSet.add(e);
            this.hitEnemy(e, pr.dmg, pr.weaponId, 75);
            if (pr.bouncesLeft > 0) {
              pr.bouncesLeft--;
              if (pr.rampDmg) pr.dmg = Math.round(pr.dmg * 1.12);
              const next = this.enemies
                .filter((m) => !m.dead && !pr.hitSet.has(m) && distSq(pr.x, pr.y, m.x, m.y) < 340 * 340)
                .sort((a, b) => distSq(pr.x, pr.y, a.x, a.y) - distSq(pr.x, pr.y, b.x, b.y))[0];
              if (next) {
                const a = Math.atan2(next.y - 16 - pr.y, next.x - pr.x);
                pr.vx = Math.cos(a) * pr.speed;
                pr.vy = Math.sin(a) * pr.speed;
                pr.life = Math.max(pr.life, 0.9);
              } else {
                pr.life = 0;
              }
              break;
            } else {
              pr.life = 0;
              break;
            }
          } else {
            if (pr.hitSet.has(e)) continue;
            pr.hitSet.add(e);
            pr.pierce--;
            this.hitEnemy(e, pr.dmg, pr.weaponId, pr.kind?.startsWith("essay") ? 170 : 85);
            if (pr.pierce <= 0) { pr.life = 0; break; }
          }
        }
      }
      this.hitPropsInCircle(pr.x, pr.y, pr.r, pr.dmg);
    }
    this.projectiles = this.projectiles.filter((pr) => pr.life > 0);
  }

  updateSummonsAndBombs(dt) {
    for (let i = this.thrownBombs.length - 1; i >= 0; i--) {
      const tb = this.thrownBombs[i];
      tb.t += dt;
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
    for (const pr of this.enemyProjs) {
      pr.life -= dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      if (distSq(pr.x, pr.y, p.x, p.y - 18) <= (pr.r + p.r - 2) * (pr.r + p.r - 2)) {
        this.damagePlayer(pr.dmg, true);
        pr.life = 0;
      }
    }
    this.enemyProjs = this.enemyProjs.filter((pr) => pr.life > 0);
  }

  updateZonesAndEffects(dt) {
    const p = this.player;
    for (const z of this.zones) {
      z.life -= dt;
      z.tick -= dt;
      if (z.evolved) {
        z.x += (p.x - z.x) * 0.45 * dt;
        z.y += (p.y - z.y) * 0.45 * dt;
      }
      if (z.tick <= 0) {
        z.tick = 0.34;
        for (const e of this.enemies) {
          if (e.dead) continue;
          if (distSq(z.x, z.y, e.x, e.y) <= (z.r + e.r) * (z.r + e.r)) {
            e.slowTimer = 0.55;
            this.hitEnemy(e, z.dmg, "pie", 0);
          }
        }
      }
    }
    this.zones = this.zones.filter((z) => z.life > 0);
    for (const s of this.slashes) s.life -= dt;
    this.slashes = this.slashes.filter((s) => s.life > 0);
    for (const l of this.lightnings) l.life -= dt;
    this.lightnings = this.lightnings.filter((l) => l.life > 0);
    for (const dw of this.domainWaves) dw.life -= dt;
    this.domainWaves = this.domainWaves.filter((dw) => dw.life > 0);
    for (const bs of this.backstabFlashes) bs.life -= dt;
    this.backstabFlashes = this.backstabFlashes.filter((bs) => bs.life > 0);
    for (const fr of this.flashRings) fr.life -= dt;
    this.flashRings = this.flashRings.filter((fr) => fr.life > 0);
    for (const lb of this.laserBeams) lb.life -= dt;
    this.laserBeams = this.laserBeams.filter((lb) => lb.life > 0);

    for (const bm of this.bossBeams) {
      if (bm.warn > 0) {
        bm.warn -= dt;
        if (bm.warn <= 0) {
          sound.playThunder();
          this.shake = Math.max(this.shake, 7);
        }
      } else {
        bm.active -= dt;
        if (!bm.hit && distSq(bm.x, bm.y, p.x, p.y) <= (bm.r + p.r) * (bm.r + p.r)) {
          bm.hit = true;
          this.damagePlayer(34 + this.endlessCycle * 7, true);
        }
      }
    }
    this.bossBeams = this.bossBeams.filter((bm) => bm.warn > 0 || bm.active > 0);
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
    for (const pt of this.particles) {
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.94; pt.vy *= 0.94;
    }
    this.particles = this.particles.filter((pt) => pt.life > 0);
    for (const ft of this.floatTexts) { ft.life -= dt; ft.y += ft.vy * dt; }
    this.floatTexts = this.floatTexts.filter((ft) => ft.life > 0);
    for (const sb of this.speechBubbles) sb.life -= dt;
    this.speechBubbles = this.speechBubbles.filter((sb) => sb.life > 0 && sb.target && !sb.target.dead);
    for (const ai of this.afterimages) ai.alpha -= dt * 2.5;
    this.afterimages = this.afterimages.filter((ai) => ai.alpha > 0);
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
    this.cb.onHud?.({
      player: this.player,
      bosses: this.activeBosses.filter((b) => !b.dead),
      time: this.time,
      stage: this.getCurrentStage(),
      endlessMode: this.endlessMode,
      endlessCycle: this.endlessCycle,
      endlessModifiers: this.endlessModifiers,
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

    // 2. 清爽镂空地面法阵层（永远在所有角色与敌弹下方，绝不挡视线！）
    renderGroundWeaponEffects(ctx, this);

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
        pk.kind === "coffee" ? "item_coffee" :
        pk.kind === "magnet" ? "item_magnet" :
        pk.kind === "bomb" ? "item_bomb" :
        pk.kind === "snack" ? "item_snack" : "drop_cash_gold";
      const img = assets.get(ik);
      if (pk.kind === "chest") {
        const g = ctx.createRadialGradient(0, 0, 6, 0, 0, 42);
        g.addColorStop(0, "rgba(255, 224, 90, 0.7)");
        g.addColorStop(1, "rgba(255, 160, 40, 0)");
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(0, 0, 42, 0, Math.PI * 2); ctx.fill();
      }
      if (img) {
        ctx.imageSmoothingEnabled = false;
        const sz = pk.kind === "chest" ? 36 : 26;
        ctx.drawImage(img, -sz / 2, -sz / 2, sz, sz);
      }
      if (pk.kind === "chest") {
        ctx.fillStyle = "#fff5be";
        ctx.font = "bold 11px Microsoft YaHei, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("★ 超武宝箱", 0, -24);
      }
      ctx.restore();
    }

    for (const ai of this.afterimages) {
      ctx.save();
      ctx.globalAlpha = ai.alpha * 0.4;
      ctx.fillStyle = "#d92b44";
      ctx.beginPath(); ctx.ellipse(ai.x, ai.y - 24, 15, 22, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // 5. 地图龙小弟 NPC
    const xdImg = assets.get("npc_xiaodi");
    for (const npc of this.npcs) {
      ctx.save();
      ctx.translate(npc.x, npc.y);
      ctx.strokeStyle = "rgba(94, 242, 168, 0.75)";
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(0, 0, 26 + Math.sin(npc.bob) * 3, 0, Math.PI * 2); ctx.stroke();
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
        if (pr.hitFlash > 0) ctx.filter = "brightness(2.2)";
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
          const g = ctx.createRadialGradient(ob.x, ob.y - 42, 8, ob.x, ob.y - 16, 105);
          g.addColorStop(0, "rgba(255, 210, 120, 0.2)");
          g.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(ob.x, ob.y - 16, 105, 0, Math.PI * 2); ctx.fill();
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
        ctx.fillStyle = "rgba(255, 68, 92, 0.22)";
        ctx.beginPath(); ctx.arc(bm.x, bm.y, bm.r, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "#ffe066"; ctx.lineWidth = 2.5; ctx.stroke();
        ctx.beginPath(); ctx.arc(bm.x, bm.y, bm.r * bm.warn, 0, Math.PI * 2);
        ctx.strokeStyle = "#ff445c"; ctx.stroke();
      } else {
        ctx.fillStyle = "rgba(255, 58, 86, 0.72)";
        ctx.fillRect(bm.x - bm.r * 0.55, bm.y - 460, bm.r * 1.1, 460);
        ctx.fillStyle = "#fff6db";
        ctx.fillRect(bm.x - bm.r * 0.22, bm.y - 460, bm.r * 0.44, 460);
      }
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
    if (this.npcs[0]) this.drawOffscreenIndicator(ctx, this.npcs[0], "#5ef2a8", "小弟", W, H, camX, camY);

    if (this.flashAlpha > 0) {
      ctx.fillStyle = `rgba(255, 244, 214, ${this.flashAlpha})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  drawEnemy(ctx, e) {
    if (e.chargePrep > 0) {
      ctx.save();
      ctx.strokeStyle = "rgba(255, 64, 88, 0.85)";
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(e.x, e.y - 16);
      ctx.lineTo(e.x + e.chargeDirX * 235, e.y - 16 + e.chargeDirY * 235);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(e.x, e.y);

    ctx.fillStyle = "rgba(0, 0, 0, 0.44)";
    ctx.beginPath(); ctx.ellipse(0, 2, e.r * 0.9, e.r * 0.36, 0, 0, Math.PI * 2); ctx.fill();

    if (e.isBoss) {
      const r = e.r * 1.45 + Math.sin(this.time * 8) * 5;
      ctx.strokeStyle = e.phase === 2 ? "#ffe066" : "#ff3b52";
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, -e.drawH * 0.42, r, 0, Math.PI * 2); ctx.stroke();
    } else if (e.namedElite) {
      ctx.strokeStyle = e.tagColor;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, -e.drawH * 0.44, e.r * 1.38 + Math.sin(this.time * 9) * 3, 0, Math.PI * 2); ctx.stroke();
    } else if (e.isElite) {
      ctx.strokeStyle = "rgba(255, 92, 54, 0.9)";
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(0, -e.drawH * 0.45, e.r * 1.3, 0, Math.PI * 2); ctx.stroke();
    }

    const bob = Math.sin(this.time * 10 + e.x * 0.05) * 2.5;
    const flip = e.facing > 0 ? -1 : 1;
    ctx.translate(0, bob);
    ctx.scale(flip, 1);
    ctx.imageSmoothingEnabled = false;

    const sprKey = e.isBoss ? (e.phase === 2 ? e.p2Sprite : e.p1Sprite) : e.sprite;
    const img = assets.get(sprKey);
    const h = e.drawH * (e.isBoss && e.phase === 2 ? 1.15 : 1);
    if (e.hitFlash > 0) ctx.filter = "brightness(2.35) contrast(1.15)";
    if (img) {
      const w = (img.width / img.height) * h;
      ctx.drawImage(img, -w / 2, -h + 4, w, h);
    } else {
      ctx.fillStyle = e.namedElite ? e.tagColor : e.isElite ? "#ff9848" : "#e03647";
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
