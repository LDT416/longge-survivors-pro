// 《卖报纸的小饿龙：无尽清算猎人 Pro》60Hz 高并发无尽肉鸽引擎

import { assets } from "./assets.js";
import { sound } from "./audio.js";
import { drawLonggeSurvivor } from "./rig.js";
import { renderWeaponEffects, updateAllWeapons } from "./weapons.js";
import {
  BASE_STAGE_DURATION,
  BOSS_DEFS,
  CHARACTER_SKINS,
  ENDINGS,
  ENDLESS_MODIFIERS,
  ENEMY_TYPES,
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
    this.cb = callbacks; // { onHud, onToast, onLevelUp, onChest, onNpcEvent, onMilestoneChoice, onGameOver, onVictory }

    this.running = false;
    this.paused = false;
    this.viewW = 1280;
    this.viewH = 720;
    this.keys = {};
    this.joyVec = { x: 0, y: 0, active: false };

    this.resetState("default");
  }

  resetState(skinId = "default") {
    this.skinDef = CHARACTER_SKINS.find((s) => s.id === skinId) || CHARACTER_SKINS[0];
    this.time = 0;
    this.shake = 0;
    this.flashAlpha = 0;
    this.spawnTimer = 0;
    this.propSpawnTimer = 4.0;
    this.npcSpawnTimer = 22.0;
    this.ringEventTriggered = false;
    this.nextBannerIdx = 0;
    this.spawnedBossIds = new Set();
    this.activeBosses = [];

    // 无尽轮回 & 剧情决策状态
    this.endlessMode = false;
    this.endlessCycle = 0;
    this.endlessDualSpawnedForCycle = false;
    this.nextLoopAt = BASE_STAGE_DURATION;
    this.endlessModifiers = [];
    this.endlessSpawnTimer = 0;
    this.judgementTimer = 7.0;
    this.endlessSwarmTimer = 38.0;
    this.sin = 0;
    this.betrayalFlag = false;
    this.npcCountMet = 0;
    this.maxWeapons = 6;
    this.maxPassives = 6;

    const baseHp = Math.round(125 * (this.skinDef.mods.hpMult || 1));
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
      regen: 0.4,
      shield: 0,
      shieldTimer: 0,
      level: 1,
      xp: 0,
      xpNeed: 32,
      kills: 0,
      coins: 80,
      mood: "normal",
      moodTimer: 0,
      hitFlash: 0,
      invulnTimer: 0,
      dashTimer: 0,
      dashCd: 0,
      dashMaxCd: 2.9 * (this.skinDef.mods.dashCdMult || 1),
      dashDirX: 1,
      dashDirY: 0,
      dead: false,
    };

    const startW = this.skinDef.startWeapon || "blade";
    this.weapons = { [startW]: { lv: 1, evolved: false, cd: 0.35 } };
    this.passives = {};
    this.damageByWeapon = { [startW]: 0 };

    // 实体池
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
    this.summons = [];
    this.followers = []; // 招募的永久随行龙小弟！
    this.npcs = [];      // 地图上等待交互的龙小弟 NPC
    this.gems = [];
    this.pickups = [];
    this.props = [];     // 可击破物件（报亭、贩卖机）
    this.obstacles = []; // 街景碰撞体（路灯、路障）
    this.particles = [];
    this.floatTexts = [];
    this.afterimages = [];
  }

  startNewRun(skinId = "default") {
    this.resetState(skinId);
    this.running = true;
    this.paused = false;

    // 开局布置街景物件与 1 名引导龙小弟 NPC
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
    p.invulnTimer = Math.max(p.invulnTimer, st.invulnBonus + 0.35);
    p.dashCd = st.dashMaxCd;
    sound.playDash();
    this.spawnParticles(p.x, p.y - 20, "#f5ecd7", 12, 220);
    this.addFloatText(p.x, p.y - 54, "滑步突围!", "#ffe082");
  }

  // ==================== 属性加成计算 ====================
  getStats() {
    const ps = this.passives;
    const sm = this.skinDef.mods;
    return {
      maxHp: Math.round(125 * (sm.hpMult || 1) * (1 + (ps.skin || 0) * 0.22)),
      regen: 0.4 + (ps.skin || 0) * 0.7,
      cdMult: Math.max(0.36, (sm.cdMult || 1) * (1 - (ps.mouth || 0) * 0.1)),
      bonusProj: ps.keyboard || 0,
      areaMult: (sm.areaMult || 1) * (1 + (ps.oven || 0) * 0.16),
      dmgMult: (sm.dmgMult || 1) * (1 + (ps.heart || 0) * 0.18 + (ps.badge || 0) * 0.1 + (this._extraDmgBoost || 0)),
      moveSpeed: 198 * (sm.spdMult || 1) * (1 + (ps.shoes || 0) * 0.1),
      magnetR: 96 * (1 + (ps.shoes || 0) * 0.28),
      ccMult: 1 + (ps.badge || 0) * 0.25,
      dmgReduce: Math.min(0.42, (ps.sunglass || 0) * 0.08),
      invulnBonus: (ps.sunglass || 0) * 0.05,
      greedMult: (sm.greedMult || 1) * (1 + (ps.glove || 0) * 0.25),
      critChance: 0.14 + (sm.critBonus || 0) + (ps.glove || 0) * 0.05,
      critMult: 1.65 + (ps.cloak || 0) * 0.22,
      dashMaxCd: Math.max(1.25, 2.9 * (sm.dashCdMult || 1) * Math.pow(0.88, ps.mask || 0)),
      xpMult: (sm.xpMult || 1) * (1 + (ps.handbook || 0) * 0.15),
      minionDmgMult: 1 + (ps.handbook || 0) * 0.24,
    };
  }

  getCurrentStage() {
    if (this.endlessMode) {
      const idx = (3 + this.endlessCycle) % STAGES.length;
      return STAGES[idx];
    }
    if (this.time < 105) return STAGES[0];
    if (this.time < 205) return STAGES[1];
    if (this.time < 280) return STAGES[2];
    return STAGES[3];
  }

  // ==================== 升级三选一 & 超武进化 ====================
  buildUpgradeChoices() {
    const pool = [];
    const weaponCount = Object.keys(this.weapons).length;
    const passiveCount = Object.keys(this.passives).length;

    for (const w of Object.values(WEAPONS)) {
      const owned = this.weapons[w.id];
      const hasPair = (this.passives[w.pairPassive] || 0) >= 1;
      if (owned) {
        if (owned.lv < MAX_WEAPON_LV && !owned.evolved) {
          pool.push({
            kind: "weapon",
            id: w.id,
            iconKey: w.iconKey,
            name: w.name,
            tag: `Lv.${owned.lv} → Lv.${owned.lv + 1}`,
            desc: w.desc[owned.lv] || w.desc[w.desc.length - 1],
            pairHint: PASSIVES[w.pairPassive] ? `超武搭档：${PASSIVES[w.pairPassive].name}` : "",
            weight: hasPair ? 4.2 : 3.2,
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
          pairHint: `满级进化：${w.evoName}`,
          weight: hasPair ? 3.5 : 2.1,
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
          pairHint: hasPair ? `★ 已持对应武器！满级可开宝箱超武进化！` : "",
          weight: hasPair ? 3.8 : 1.7,
        });
      }
    }

    if (pool.length === 0) {
      return [
        { kind: "bonus_heal", id: "heal", iconKey: "item_coffee", name: "特大杯鳄鱼眼泪", tag: "续航补给", desc: "立刻恢复 55% 厚脸皮血量，并获得 +300 昧心钱！", pairHint: "" },
        { kind: "bonus_atk", id: "atk", iconKey: "p_heart", name: "无底线狂暴强化", tag: "无尽成长", desc: "全武器永久伤害额外 +12%（突破上限专打后期！）", pairHint: "" },
        { kind: "bonus_shield", id: "shield", iconKey: "p_mask", name: "厚颜无耻白莲盾", tag: "无尽保命", desc: "获得 40 点虚伪护盾 + 翻滚立刻刷新！", pairHint: "" },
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
        this.weapons[choice.id] = { lv: 1, evolved: false, cd: 0.22 };
        this.damageByWeapon[choice.id] = this.damageByWeapon[choice.id] || 0;
      } else {
        this.weapons[choice.id].lv = Math.min(MAX_WEAPON_LV, this.weapons[choice.id].lv + 1);
      }
    } else if (choice.kind === "passive") {
      const oldMax = this.getStats().maxHp;
      this.passives[choice.id] = Math.min(MAX_PASSIVE_LV, (this.passives[choice.id] || 0) + 1);
      const newMax = this.getStats().maxHp;
      this.player.maxHp = newMax;
      if (newMax > oldMax) this.player.hp += newMax - oldMax;
    } else if (choice.kind === "bonus_heal") {
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + Math.round(this.player.maxHp * 0.55));
      this.player.coins += 300;
    } else if (choice.kind === "bonus_atk") {
      this._extraDmgBoost = (this._extraDmgBoost || 0) + 0.12;
    } else if (choice.kind === "bonus_shield") {
      this.player.shield = Math.min(80, (this.player.shield || 0) + 40);
      this.player.dashCd = 0;
    }
    this.paused = false;
    this.setMood("smug", 1.4);
    this.emitHud();
  }

  openBossChest() {
    const rewards = [];
    for (const [wid, st] of Object.entries(this.weapons)) {
      const def = WEAPONS[wid];
      if (st.lv >= MAX_WEAPON_LV && !st.evolved && (this.passives[def.pairPassive] || 0) >= 1) {
        st.evolved = true;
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
    this.player.coins += 420;
    rewards.push({
      isEvolution: false,
      iconKey: "drop_cash_red",
      name: "血汗赃款大礼包",
      tag: "+420 昧心钱 & 回血",
      desc: `顺手恢复 ${healAmt} 点厚脸皮血量！`,
    });

    this.paused = true;
    this.clearInput();
    const hasEvo = rewards.some((r) => r.isEvolution);
    sound.playChestOpen(hasEvo);
    this.cb.onChest?.(rewards, hasEvo);
    this.emitHud();
  }

  // ==================== 龙小弟 NPC 系统与随机事件 ====================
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

  triggerNpcInteraction(npc) {
    this.npcCountMet++;
    this.paused = true;
    this.clearInput();
    sound.playNpc();

    // 150s 后或罪孽较高时概率触发“看清真面目觉醒反转事件”！
    const isAwakenEvent = (this.time > 150 || this.endlessMode) && (this.sin >= 1 || Math.random() < 0.42);
    if (isAwakenEvent) {
      this.cb.onNpcEvent?.({
        type: "awaken",
        title: "⚠️ 龙小弟翻出聊天记录，当场破防对峙！",
        quote: "“龙哥！！他们说你连热心同事的垫付款和老同学的钱都骗、还背后拉黑嘲讽别人……你老实告诉我，群里发的聊天截图是不是真的？！”",
        coins: this.player.coins,
        options: [
          {
            id: "hush",
            label: "💴 重金转账封口（-220 昧心钱）",
            desc: "暂时稳住局面！获得 45 点虚伪护盾 + 立刻吸光周围经验钞票，罪孽 +1。",
            disabled: this.player.coins < 220,
          },
          {
            id: "silence",
            label: "🚫 当场拉黑踢群！彻底撕破脸",
            desc: "引发红眼怒潮预警，但直接抢夺 1 个【黄金超武宝箱】！注：会触发【龙小弟倒戈】结局分支！",
          },
        ],
      });
    } else {
      const canRecruit = this.followers.length < 3;
      const canExpandSlot = this.maxWeapons < 8;
      this.cb.onNpcEvent?.({
        type: "normal",
        title: "🧢 路遇被画饼洗脑的「龙小弟」",
        quote: "“龙哥！我在新圈子里一直帮您宣传呢！外面那帮讨债的太不懂您的清高了，需要我帮忙干啥不？”",
        coins: this.player.coins,
        options: [
          {
            id: "recruit",
            label: canRecruit ? "🤝 画饼招募随行护卫（-140 昧心钱）" : "🤝 激励现有小弟（-120 昧心钱）",
            desc: canRecruit
              ? `招募 1 名永久随行龙小弟（当前 ${this.followers.length}/3）：帮你自动吸钞票、发弹弓、关键时挡致命伤！`
              : "全随行龙小弟攻速与弹弓伤害永久 +30%！",
            disabled: this.player.coins < (canRecruit ? 140 : 120),
          },
          {
            id: "slot",
            label: canExpandSlot ? "🛒 黑心黑市：武器&被动上限 +1 槽（-260 钱）" : "🛒 黑心黑市：全武器伤害 +14%（-200 钱）",
            desc: canExpandSlot
              ? `突破 6 槽限制，解锁第 ${this.maxWeapons + 1} 个武器与被动槽位（无尽神装必备）！`
              : "无尽强力属性增幅 + 回血 40%！",
            disabled: this.player.coins < (canExpandSlot ? 260 : 200),
          },
          {
            id: "freeload",
            label: "😏 人前装清高白嫖（免费）",
            desc: "摆出高人姿态婉拒，顺手白拿 +120 经验值与 +60 昧心钱。",
          },
        ],
      });
    }
  }

  resolveNpcChoice(optionId) {
    const p = this.player;
    let triggeredSubModal = false;
    if (optionId === "recruit") {
      if (this.followers.length < 3 && p.coins >= 140) {
        p.coins -= 140;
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
      if (this.maxWeapons < 8 && p.coins >= 260) {
        p.coins -= 260;
        this.maxWeapons++;
        this.maxPassives++;
        this.addFloatText(p.x, p.y - 60, `🔓 槽位突破至 ${this.maxWeapons} 格！`, "#ffe066", true);
      } else if (p.coins >= 200) {
        p.coins -= 200;
        this._extraDmgBoost = (this._extraDmgBoost || 0) + 0.14;
        p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * 0.4));
        this.addFloatText(p.x, p.y - 60, "🔥 黑市伤害 +14% & 回血！", "#ff8c66", true);
      }
    } else if (optionId === "freeload") {
      triggeredSubModal = this.gainXp(120);
      p.coins += 60;
      this.addFloatText(p.x, p.y - 54, "😏 清高白嫖 +120XP", "#7ce0ff");
    } else if (optionId === "hush" && p.coins >= 220) {
      p.coins -= 220;
      this.sin += 1;
      p.shield = Math.min(80, (p.shield || 0) + 45);
      this.gems.forEach((g) => (g.magnetized = true));
      this.addFloatText(p.x, p.y - 60, "💴 重金封口 +45护盾！", "#ffe066", true);
    } else if (optionId === "silence") {
      this.sin += 2;
      this.betrayalFlag = true;
      sound.playBossWarn();
      // 刷 6 个红眼讨债青年围剿，同时在脚下掉 1 个黄金宝箱！
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        this.spawnEnemy("creditor", p.x + Math.cos(a) * 280, p.y + Math.sin(a) * 280, 1.1, true);
      }
      this.pickups.push({ x: p.x + 36, y: p.y, kind: "chest", bob: 0 });
      this.cb.onToast?.("🚫 当场拉黑龙小弟！", "仇恨爆表引来红眼精英，但爆出了【黄金清算宝箱】！", 4.5);
    }
    if (!triggeredSubModal) this.paused = false;
    this.emitHud();
    return triggeredSubModal;
  }

  // ==================== 无尽清算轮回决策 ====================
  chooseMilestoneDecision(enterEndless) {
    if (!enterEndless) {
      this.running = false;
      sound.stopBgm();
      sound.playSiren();
      const ending = this.resolveEnding(true);
      this.cb.onVictory?.(this.getRunSummary(true, ending));
      return;
    }

    // 踏入（或进入下一轮）无尽清算轮回！！
    this.endlessMode = true;
    this.endlessCycle++;
    this.endlessLoopCleared = false;
    this.nextLoopAt = this.time + 120; // 每轮无尽 120 秒迎来双Boss终极考验！
    const availMods = ENDLESS_MODIFIERS.filter((m) => !this.endlessModifiers.includes(m.id));
    const nextMod = availMods.length > 0
      ? availMods[Math.floor(Math.random() * availMods.length)]
      : ENDLESS_MODIFIERS[Math.floor(Math.random() * ENDLESS_MODIFIERS.length)];
    if (!this.endlessModifiers.includes(nextMod.id)) {
      this.endlessModifiers.push(nextMod.id);
    }

    this.player.hp = Math.min(this.player.maxHp, this.player.hp + Math.round(this.player.maxHp * 0.6));
    this.player.invulnTimer = 2.0;
    this.paused = false;
    sound.startBgm("endless");
    // 奖励一个黄金超武宝箱助战无尽！
    this.pickups.push({ x: this.player.x + 48, y: this.player.y, kind: "chest", bob: 0 });
    this.cb.onToast?.(
      `🔥 无尽清算第 ${this.endlessCycle} 轮开启！`,
      `新增怨念词条【${nextMod.label}】：${nextMod.desc}`,
      5.5
    );
    this.emitHud();
  }

  resolveEnding(victory) {
    if (!victory) {
      if (this.endlessMode) return ENDINGS.death_endless;
      if (this.weapons.qqdomain || this.weapons.blockwall || this.sin >= 2) return ENDINGS.death_island;
      return ENDINGS.death_wheel;
    }
    if (this.betrayalFlag || this.sin >= 2) return ENDINGS.win_betrayal;
    if (this.endlessCycle >= 1) return ENDINGS.win_emperor;
    return ENDINGS.win_siren;
  }

  // ==================== 辅助生成与特效 ====================
  spawnParticles(x, y, color, count = 8, speed = 180) {
    if (this.particles.length > 280) return;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (0.3 + Math.random() * 0.75) * speed;
      this.particles.push({
        x, y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 3 + Math.random() * 4,
        color,
        life: 0.25 + Math.random() * 0.28,
        maxLife: 0.53,
      });
    }
  }

  addFloatText(x, y, text, color = "#fff", big = false) {
    if (this.floatTexts.length > 55) this.floatTexts.shift();
    this.floatTexts.push({ x, y, text, color, big, vy: -46, life: 0.78, maxLife: 0.78 });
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
      p.xpNeed = Math.round(32 + p.level * 24 + Math.pow(p.level, 1.38) * 6);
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

  updateWaveDirector(dt) {
    while (this.nextBannerIdx < PHASE_BANNERS.length && this.time >= PHASE_BANNERS[this.nextBannerIdx].t) {
      const b = PHASE_BANNERS[this.nextBannerIdx++];
      this.cb.onToast?.(b.title, b.sub, 4.6);
    }

    // 150s 债主 28 人死亡包围环
    if (!this.ringEventTriggered && this.time >= 150) {
      this.ringEventTriggered = true;
      sound.playBossWarn();
      const count = 28;
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2;
        this.spawnEnemy("creditor", this.player.x + Math.cos(ang) * 395, this.player.y + Math.sin(ang) * 395, 0.9, i % 7 === 0);
      }
    }

    // 第1轮 3 位定时大 Boss
    if (!this.endlessMode) {
      for (const bdef of BOSS_DEFS.slice(0, 3)) {
        if (this.time >= bdef.spawnTime && !this.spawnedBossIds.has(bdef.id)) {
          this.spawnedBossIds.add(bdef.id);
          this.spawnBoss(bdef, 1);
        }
      }
    } else {
      // 无尽模式：周期生成当前轮次高强双 Boss 协同夹击 & 词条天罚！
      if (this.time >= this.nextLoopAt && this.activeBosses.length === 0 && !this.endlessDualSpawnedForCycle) {
        this.endlessDualSpawnedForCycle = true;
        const scale = Math.pow(1.48, this.endlessCycle);
        const b4 = BOSS_DEFS[3];
        const b5 = BOSS_DEFS[4];
        this.spawnBoss(b4, scale);
        this.spawnBoss(b5, scale * 1.08);
        this.cb.onToast?.(
          `💀 无尽双 Boss 降临 (第 ${this.endlessCycle} 轮)！`,
          "【虚伪心魔】与【终极清算天平使】联手封锁全场！击败双Boss开启抉择门！",
          5.5
        );
      }

      if (this.endlessModifiers.includes("judgement")) {
        this.judgementTimer -= dt;
        if (this.judgementTimer <= 0) {
          this.judgementTimer = Math.max(2.6, 5.2 - this.endlessCycle * 0.45);
          for (let i = 0; i < 3; i++) {
            const a = Math.random() * Math.PI * 2;
            const d = i === 0 ? 18 : 95 + Math.random() * 140;
            this.bossBeams.push({
              x: this.player.x + Math.cos(a) * d,
              y: this.player.y + Math.sin(a) * d,
              r: 58,
              warn: 0.95,
              active: 0.35,
              hit: false,
            });
          }
        }
      }

      if (this.endlessModifiers.includes("swarm")) {
        this.endlessSwarmTimer -= dt;
        if (this.endlessSwarmTimer <= 0) {
          this.endlessSwarmTimer = 42;
          sound.playBossWarn();
          for (let i = 0; i < 32; i++) {
            const a = (i / 32) * Math.PI * 2;
            this.spawnEnemy(i % 3 === 0 ? "bestie" : "creditor", this.player.x + Math.cos(a) * 410, this.player.y + Math.sin(a) * 410, 1.0, i % 8 === 0);
          }
          this.cb.onToast?.("⚠️ 怨念死亡合围！", "32 名狂暴追兵从四面八方收紧包围圈！", 4.0);
        }
      }
    }

    // 动态刷怪密度 + 后期红眼精英概率飙升！
    this.spawnTimer -= dt;
    const baseCap = this.time < 55 ? 50 : this.time < 150 ? 92 : 132;
    const cap = this.endlessMode ? Math.min(185, 138 + this.endlessCycle * 15) : baseCap;
    const interval = this.endlessMode
      ? Math.max(0.14, 0.22 - this.endlessCycle * 0.02)
      : this.time < 45 ? 0.6 : this.time < 120 ? 0.36 : 0.24;

    if (this.spawnTimer <= 0 && this.enemies.length < cap) {
      this.spawnTimer = interval;
      const batch = this.endlessMode ? 5 : this.time < 60 ? 2 : this.time < 180 ? 3 : 4;
      const eliteChance = this.endlessMode
        ? Math.min(0.35, 0.16 + this.endlessCycle * 0.04 + (this.endlessModifiers.includes("armor") ? 0.08 : 0))
        : this.time > 150 ? 0.12 : this.time > 50 ? 0.05 : 0;

      for (let i = 0; i < batch; i++) {
        const kind = this.pickEnemyKindForTime(this.time);
        this.spawnEnemy(kind, null, null, 1, Math.random() < eliteChance);
      }
    }

    // 街头可击破物件与龙小弟 NPC 定期刷新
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
      this.cb.onToast?.("🧢 地图出现「龙小弟」NPC！", "顺着青色雷达箭头过去，可招募随行、逛黑市或触发事件！", 3.8);
    }
  }

  pickEnemyKindForTime(t) {
    const r = Math.random();
    if (t < 50) return r < 0.45 ? "colleague_m" : r < 0.8 ? "colleague_f" : "classmate";
    if (t < 110) return r < 0.25 ? "colleague_m" : r < 0.5 ? "colleague_f" : r < 0.8 ? "classmate" : "creditor";
    if (t < 195 && !this.endlessMode) {
      return r < 0.34 ? "creditor" : r < 0.64 ? "exfriend" : r < 0.85 ? "classmate" : "bestie";
    }
    if (r < 0.3) return "bestie";
    if (r < 0.52) return "guard";
    if (r < 0.78) return "creditor";
    return "exfriend";
  }

  spawnEnemy(kind, forcedX = null, forcedY = null, hpScale = 1, isElite = false) {
    const spec = ENEMY_TYPES[kind] || ENEMY_TYPES.colleague_m;
    const ang = Math.random() * Math.PI * 2;
    const dist = Math.max(this.viewW, this.viewH) * 0.56 + 70 + Math.random() * 90;
    const x = forcedX ?? this.player.x + Math.cos(ang) * dist;
    const y = forcedY ?? this.player.y + Math.sin(ang) * dist;

    // 后期指数级进化成长曲线（绝不割草无聊！）
    const endlessHpMult = this.endlessMode ? Math.pow(1.52, this.endlessCycle) : 1;
    const endlessDmgMult = this.endlessMode ? Math.pow(1.22, this.endlessCycle) : 1;
    const eliteHpMult = isElite ? 4.4 : 1;
    const timeMult = (1 + this.time / 135) * endlessHpMult * hpScale * eliteHpMult;

    const hasteBonus = this.endlessModifiers.includes("haste") ? 1.22 : 1;
    const speedScale = (1 + Math.min(0.65, this.time / 650 + this.endlessCycle * 0.14)) * hasteBonus;

    this.enemies.push({
      kind,
      sprite: spec.sprite,
      label: isElite ? `红眼·${spec.label}` : spec.label,
      x,
      y,
      vx: 0,
      vy: 0,
      kbx: 0,
      kby: 0,
      r: Math.round(spec.r * (isElite ? 1.28 : 1)),
      drawH: Math.round(spec.drawH * (isElite ? 1.32 : 1)),
      hp: Math.round(spec.hp * timeMult),
      maxHp: Math.round(spec.hp * timeMult),
      dmg: Math.round(spec.dmg * (1 + this.time / 440) * endlessDmgMult * (isElite ? 1.4 : 1)),
      speed: spec.speed * speedScale * (isElite ? 1.15 : 1),
      xp: Math.round(spec.xp * (isElite ? 4.5 : 1)),
      ranged: !!spec.ranged || (isElite && Math.random() < 0.35),
      charger: !!spec.charger || isElite,
      shieldFront: !!spec.shieldFront,
      isElite,
      chargeCd: 3.5 + Math.random() * 2.5,
      chargePrep: 0,
      chargeRun: 0,
      chargeDirX: 0,
      chargeDirY: 0,
      shootCd: 2.0 + Math.random() * 1.4,
      facing: -1,
      hitFlash: 0,
      slowTimer: 0,
      stunTimer: 0,
      isBoss: false,
      dead: false,
    });
  }

  spawnBoss(bdef, cycleScale = 1) {
    const ang = Math.random() * Math.PI * 2;
    const dist = Math.min(this.viewW, this.viewH) * 0.46 + 130;
    const hp = Math.round(bdef.hp * cycleScale);
    const dmg = Math.round(bdef.dmg * (1 + this.endlessCycle * 0.22));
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
      speed: bdef.speed * (1 + this.endlessCycle * 0.1),
      xp: bdef.xp,
      facing: -1,
      hitFlash: 0,
      slowTimer: 0,
      stunTimer: 0,
      skillTimer: 2.2,
      summonTimer: 7.5,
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
      hp: 45 + Math.round(this.time * 0.3),
      hitFlash: 0,
    });
  }

  spawnObstacleNearPlayer(dist) {
    const ang = Math.random() * Math.PI * 2;
    const x = this.player.x + Math.cos(ang) * dist;
    const y = this.player.y + Math.sin(ang) * dist;
    if (distSq(x, y, this.player.x, this.player.y) < 160 * 160) return;
    this.obstacles.push({
      x,
      y,
      kind: Math.random() < 0.5 ? "lamp" : "barricade",
      r: 18,
    });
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

    // 哭惨面具周期自动补充虚伪护盾
    if ((this.passives.mask || 0) >= 1) {
      p.shieldTimer += dt;
      if (p.shieldTimer >= 10) {
        p.shieldTimer = 0;
        p.shield = Math.min(50, Math.max(p.shield || 0, 10 + this.passives.mask * 4));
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

    // 与城市路灯/路障圆滑分离不卡墙，远离的街景物件自动回收重构
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const ob = this.obstacles[i];
      const dx = p.x - ob.x;
      const dy = p.y - ob.y;
      const minD = p.r + ob.r;
      const d2 = dx * dx + dy * dy;
      if (d2 > 1350 * 1350) {
        this.obstacles.splice(i, 1);
        continue;
      }
      if (d2 > 0.01 && d2 < minD * minD) {
        const d = Math.sqrt(d2);
        p.x = ob.x + (dx / d) * minD;
        p.y = ob.y + (dy / d) * minD;
      }
    }

    // 检查是否靠近地图上的「龙小弟 NPC」
    for (let i = this.npcs.length - 1; i >= 0; i--) {
      const npc = this.npcs[i];
      npc.life -= dt;
      npc.bob += dt * 4;
      if (npc.life <= 0) {
        this.npcs.splice(i, 1);
        continue;
      }
      if (distSq(p.x, p.y, npc.x, npc.y) < 54 * 54) {
        this.npcs.splice(i, 1);
        this.triggerNpcInteraction(npc);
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

      // 帮主人吸引附近钞票！
      for (const g of this.gems) {
        if (!g.magnetized && distSq(f.x, f.y, g.x, g.y) < 130 * 130) g.magnetized = true;
      }

      // 发射小弹弓助攻！
      f.shootCd -= dt;
      if (f.shootCd <= 0 && this.enemies.length > 0) {
        f.shootCd = 1.15;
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
            dmg: Math.round(18 * st.dmgMult * st.minionDmgMult * f.dmgBoost),
            pierce: 1,
            hitSet: new Set(),
            life: 1.4,
          });
        }
      }
    });
  }

  damagePlayer(rawDmg) {
    const p = this.player;
    if (p.dead || p.invulnTimer > 0) return;
    const st = this.getStats();
    let dmg = Math.max(1, Math.round(rawDmg * (1 - st.dmgReduce)));

    // 随行龙小弟忠心挡刀护主机制！
    if (p.hp - dmg <= 0 && this.followers.length > 0) {
      this.followers.pop();
      p.hp = Math.round(p.maxHp * 0.38);
      p.invulnTimer = 2.0;
      this.shake = 12;
      sound.playBomb();
      this.addFloatText(p.x, p.y - 68, "🧢 龙小弟替你挡下了致命清算！", "#72f5b4", true);
      this.cb.onToast?.("🧢 龙小弟舍身替你挡刀！", "忠心小跟班被吓跑，龙哥侥幸保住一命！", 4.0);
      return;
    }

    // 虚伪护盾先扣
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
    p.invulnTimer = 0.42 + st.invulnBonus;
    p.hitFlash = 0.2;
    this.shake = Math.max(this.shake, 7.5);
    sound.playHurt();
    this.setMood("hurt", 0.9);
    this.spawnParticles(p.x, p.y - 22, "#ff3b52", 10, 190);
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
    this.slashes.push({ x, y, a0, a1, r, evolved, life: 0.22, maxLife: 0.22 });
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
        this.hitEnemy(e, dmg, weaponId, evolved ? 225 : 185);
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
    this.spawnParticles(pr.x, pr.y - 16, "#ffd270", 16, 220);
    const roll = Math.random();
    let kind = "coffee";
    if (roll < 0.32) kind = "coffee";
    else if (roll < 0.56) kind = "magnet";
    else if (roll < 0.76) kind = "bomb";
    else if (roll < 0.90) kind = "bag";
    else kind = "snack"; // 额外召唤龙小弟或奖赏
    this.pickups.push({ x: pr.x, y: pr.y, kind, bob: Math.random() * 6 });
  }

  hitEnemy(e, dmg, weaponId, kb = 120, forceCrit = false) {
    if (e.dead) return;
    const st = this.getStats();
    const crit = forceCrit || Math.random() < st.critChance;
    let finalDmg = crit ? Math.round(dmg * st.critMult) : dmg;

    // 重盾卫士正面减伤 45%（鼓励走位绕背或背刺刃破防！）
    if (e.shieldFront && !forceCrit) {
      const fromDir = Math.sign(this.player.x - e.x) || 1;
      if (fromDir === e.facing) {
        finalDmg = Math.max(1, Math.round(finalDmg * 0.55));
      }
    }

    e.hp -= finalDmg;
    e.hitFlash = 0.11;
    this.damageByWeapon[weaponId] = (this.damageByWeapon[weaponId] || 0) + finalDmg;
    sound.playHit();

    // 霸体精英怪大幅抗击退！
    if (!e.isBoss && kb > 0) {
      const kbFactor = e.isElite ? (this.endlessModifiers.includes("armor") ? 0.15 : 0.25) : 1;
      const ang = Math.atan2(e.y - this.player.y, e.x - this.player.x);
      e.kbx = Math.cos(ang) * kb * kbFactor;
      e.kby = Math.sin(ang) * kb * kbFactor;
    }

    if (crit || e.isBoss || e.isElite || Math.random() < 0.32) {
      this.addFloatText(e.x, e.y - e.drawH * 0.7, crit ? `${finalDmg}!` : `${finalDmg}`, crit ? "#ffe066" : "#fff2dc", crit);
    }

    if (e.hp <= 0) this.killEnemy(e);
  }

  killEnemy(e) {
    if (e.dead) return;
    e.dead = true;
    this.player.kills++;
    this.spawnParticles(e.x, e.y - 18, e.isBoss ? "#ffe066" : e.isElite ? "#ff9848" : "#ff4d61", e.isBoss ? 38 : e.isElite ? 16 : 8, e.isBoss ? 320 : 175);

    if (e.isBoss) {
      this.activeBosses = this.activeBosses.filter((b) => b !== e && !b.dead);
      this.shake = 14;
      if ((e.isMilestoneFinal && !this.endlessMode) || (this.endlessMode && this.endlessDualSpawnedForCycle && this.activeBosses.length === 0)) {
        // 击败第1轮前对象 Boss 或 击杀本轮无尽全部双 Boss 后：弹出【撤离结局 vs 踏入/继续无尽轮回】抉择门！
        this.endlessDualSpawnedForCycle = false;
        this.paused = true;
        this.clearInput();
        this.flashAlpha = 0.7;
        sound.playChestOpen(true);
        this.cb.onMilestoneChoice?.(this.getRunSummary(true), this.endlessCycle);
      } else {
        this.pickups.push({ x: e.x, y: e.y, kind: "chest", bob: 0 });
        this.cb.onToast?.(`🏆 击败 ${e.name}！`, "掉落了【黄金清算宝箱】！快去捡起进化超武！", 4.2);
      }
    } else {
      const tier = e.xp >= 32 ? 2 : e.xp >= 18 ? 1 : 0;
      this.gems.push({ x: e.x, y: e.y, xp: e.xp, tier, magnetized: false });
      if (e.isElite && Math.random() < 0.35) {
        this.pickups.push({ x: e.x + 16, y: e.y, kind: Math.random() < 0.45 ? "coffee" : "bag", bob: 0 });
      }
      if (this.gems.length > 280) {
        const oldest = this.gems.shift();
        this.gems[0].xp += oldest.xp;
      }
    }
  }

  findNearestEnemies(x, y, limit = 1) {
    return this.enemies
      .filter((e) => !e.dead && distSq(x, y, e.x, e.y) < 640 * 640)
      .sort((a, b) => distSq(x, y, a.x, a.y) - distSq(x, y, b.x, b.y))
      .slice(0, limit);
  }

  // ==================== 敌人 + 狂暴精英 + 双 Boss AI ====================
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

      if (!e.isBoss && d > Math.max(this.viewW, this.viewH) * 0.94 + 260) {
        const ang = Math.atan2(p.vy, p.vx) + (Math.random() - 0.5) * 1.9;
        const rd = Math.max(this.viewW, this.viewH) * 0.56 + 60;
        e.x = p.x + Math.cos(ang) * rd;
        e.y = p.y + Math.sin(ang) * rd;
        continue;
      }

      // 冲锋闺蜜 / 红眼精英突袭预警冲锋！
      if (e.charger && !e.isBoss) {
        if (e.chargePrep > 0) {
          e.chargePrep -= dt;
          if (e.chargePrep <= 0) e.chargeRun = 0.42;
          continue;
        }
        if (e.chargeRun > 0) {
          e.chargeRun -= dt;
          e.x += e.chargeDirX * e.speed * 2.8 * dt;
          e.y += e.chargeDirY * e.speed * 2.8 * dt;
          if (distSq(e.x, e.y, p.x, p.y) < (e.r + p.r - 2) ** 2) this.damagePlayer(e.dmg);
          continue;
        }
        e.chargeCd -= dt;
        if (e.chargeCd <= 0 && d < 320 && d > 95) {
          e.chargeCd = 5.2 + Math.random() * 2.2;
          e.chargePrep = 0.45;
          e.chargeDirX = dx / d;
          e.chargeDirY = dy / d;
          continue;
        }
      }

      const spd = e.speed * (e.slowTimer > 0 ? 0.52 : 1);
      e.vx = (dx / d) * spd + e.kbx;
      e.vy = (dy / d) * spd + e.kby;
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

      // 远程怪弹幕（后期及弹幕词条发射扇形3发！）
      if (e.ranged && d < 420 && d > 100) {
        e.shootCd -= dt;
        if (e.shootCd <= 0) {
          const barrage = this.endlessModifiers.includes("barrage");
          e.shootCd = barrage ? 2.1 : 3.0;
          const shots = barrage || e.isElite ? 3 : 1;
          const baseA = Math.atan2(dy, dx);
          const pSpd = barrage ? 275 : 235;
          for (let i = 0; i < shots; i++) {
            const a = baseA + (i - (shots - 1) / 2) * 0.22;
            this.enemyProjs.push({
              x: e.x, y: e.y - 20,
              vx: Math.cos(a) * pSpd, vy: Math.sin(a) * pSpd,
              r: 8, dmg: e.dmg, kind: "brick", life: 2.6,
            });
          }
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
      this.spawnParticles(b.x, b.y - 30, "#ffe066", 30, 290);
      if (b.id === "boss3") {
        this.cb.onToast?.("前对象·二阶段觉醒！", "“姐妹们、朋友们全员上阵！把虚伪造谣者围死在血月之下！”", 4.5);
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          this.spawnEnemy(i % 2 === 0 ? "bestie" : "guard", this.player.x + Math.cos(a) * 330, this.player.y + Math.sin(a) * 330, 0.78, i % 5 === 0);
        }
      } else {
        this.cb.onToast?.(`${b.name} 暴走二阶段！`, "弹幕与移速全面狂暴！", 3.5);
      }
    }

    b.skillTimer -= dt;
    if (b.skillTimer <= 0) {
      b.skillTimer = b.phase === 2 ? 2.2 : 3.2;
      const n = b.id === "boss5" ? 14 : b.id === "boss4" ? 12 : b.id === "boss3" ? (b.phase === 2 ? 12 : 8) : b.id === "boss2" ? (b.phase === 2 ? 10 : 6) : 5;
      const baseA = Math.atan2(dy, dx);
      for (let i = 0; i < n; i++) {
        const a = b.id === "boss1" ? baseA + (i - (n - 1) / 2) * 0.24 : (i / n) * Math.PI * 2 + baseA;
        const spd = b.id === "boss4" || b.id === "boss5" ? 285 : b.id === "boss3" ? 260 : 230;
        this.enemyProjs.push({
          x: b.x,
          y: b.y - 28,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          r: b.id === "boss2" || b.id === "boss5" ? 11 : 9,
          dmg: Math.round(b.dmg * 0.8),
          kind: b.id === "boss3" || b.id === "boss5" ? "chat" : b.id === "boss2" ? "iron_ball" : "iou",
          life: 3.3,
        });
      }

      if ((b.id === "boss3" && b.phase === 2) || b.id === "boss5" || b.id === "boss4") {
        const beamCount = b.id === "boss5" ? 4 : 3;
        for (let i = 0; i < beamCount; i++) {
          const a = Math.random() * Math.PI * 2;
          const dist = i === 0 ? 18 : 95 + Math.random() * 100;
          this.bossBeams.push({
            x: this.player.x + Math.cos(a) * dist,
            y: this.player.y + Math.sin(a) * dist,
            r: 56,
            warn: 1.0,
            active: 0.35,
            hit: false,
          });
        }
      }
    }

    if ((b.id === "boss3" && b.phase === 2) || b.id === "boss4") {
      b.summonTimer -= dt;
      if (b.summonTimer <= 0 && this.enemies.length < 130) {
        b.summonTimer = 9.0;
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          this.spawnEnemy(i % 2 === 0 ? "bestie" : "guard", this.player.x + Math.cos(a) * 360, this.player.y + Math.sin(a) * 360, 0.72, i === 0);
        }
      }
    }
  }

  // ==================== 投射物、炸弹与随从逻辑 ====================
  updateProjectiles(dt) {
    for (const pr of this.projectiles) {
      pr.life -= dt;
      if (pr.boomerang) {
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
            pr.hitCooldowns.set(e, this.time + 0.25);
          } else {
            if (pr.hitSet.has(e)) continue;
            pr.hitSet.add(e);
            pr.pierce--;
          }
          this.hitEnemy(e, pr.dmg, pr.weaponId, pr.boomerang ? 140 : pr.kind?.startsWith("essay") ? 175 : 90);
          if (pr.pierce <= 0) { pr.life = 0; break; }
        }
      }
      this.hitPropsInCircle(pr.x, pr.y, pr.r, pr.dmg);
    }
    this.projectiles = this.projectiles.filter((pr) => pr.life > 0);
  }

  updateSummonsAndBombs(dt) {
    // 抛投礼盒炸弹 + 二段爆裂破片
    for (let i = this.thrownBombs.length - 1; i >= 0; i--) {
      const tb = this.thrownBombs[i];
      tb.t += dt;
      if (tb.t >= tb.dur) {
        sound.playBomb();
        this.spawnParticles(tb.tx, tb.ty, tb.evolved ? "#ffe066" : "#ff5268", 18, 240);
        this.damageInCircle(tb.tx, tb.ty, tb.r, tb.dmg, "giftbox", 180, 0);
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

    // 幻影龙小弟军团冲锋自爆
    for (let i = this.summons.length - 1; i >= 0; i--) {
      const sm = this.summons[i];
      sm.life -= dt;
      const tgt = this.findNearestEnemies(sm.x, sm.y, 1)[0];
      if (tgt) {
        const dx = tgt.x - sm.x;
        const dy = tgt.y - sm.y;
        const d = Math.hypot(dx, dy) || 1;
        sm.vx = (dx / d) * (sm.evolved ? 340 : 275);
        sm.vy = (dy / d) * (sm.evolved ? 340 : 275);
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
        this.spawnParticles(sm.x, sm.y - 14, sm.evolved ? "#ffe066" : "#5ef2a8", 16, 220);
        this.damageInCircle(sm.x, sm.y, sm.rad, sm.dmg, "megaphone", 190, 0);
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
      if (distSq(pr.x, pr.y, p.x, p.y - 18) <= (pr.r + p.r) * (pr.r + p.r)) {
        this.damagePlayer(pr.dmg);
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
          this.damagePlayer(32 + this.endlessCycle * 6);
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
          this.flashAlpha = 0.68;
          this.shake = 14;
          for (const e of this.enemies) {
            if (!e.dead && !e.isBoss && distSq(e.x, e.y, p.x, p.y) < 780 * 780) this.killEnemy(e);
          }
          this.addFloatText(p.x, p.y - 54, "终极甩锅清屏炸弹！", "#ffcf5c", true);
        } else if (pk.kind === "bag") {
          const gold = Math.round(260 * st.greedMult);
          p.coins += gold;
          sound.playGem();
          this.addFloatText(p.x, p.y - 54, `+${gold} 昧心钱`, "#ffe066", true);
        } else if (pk.kind === "snack") {
          if (this.followers.length < 3) {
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
        name: st.evolved ? def.evoName : def.name,
        evolved: st.evolved,
        lv: st.lv,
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

  // ==================== 无缝地砖无限地图 + 高能割草画面渲染 ====================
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

    // 1. Codex 精绘无缝地面地砖平铺！
    const pat = assets.getTilePattern(ctx, stage.tileKey);
    if (pat) {
      ctx.fillStyle = pat;
      ctx.fillRect(Math.floor(camX) - 4, Math.floor(camY) - 4, W + 8, H + 8);
      // 暗黑气氛遮罩保证前景粒子/怪群无比清晰
      ctx.fillStyle = this.endlessMode ? "rgba(22, 6, 16, 0.28)" : "rgba(8, 10, 18, 0.22)";
      ctx.fillRect(Math.floor(camX) - 4, Math.floor(camY) - 4, W + 8, H + 8);
    } else {
      const tile = 96;
      ctx.strokeStyle = "rgba(255,255,255,0.06)";
      ctx.lineWidth = 2;
      const x0 = Math.floor(camX / tile) * tile - tile;
      const y0 = Math.floor(camY / tile) * tile - tile;
      for (let x = x0; x <= camX + W + tile; x += tile) {
        ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, camY + H + tile); ctx.stroke();
      }
      for (let y = y0; y <= camY + H + tile; y += tile) {
        ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(camX + W + tile, y); ctx.stroke();
      }
    }

    // 2. 经验钞票（真像素图标）
    const cashGreen = assets.get("drop_cash_green");
    const cashGold = assets.get("drop_cash_gold");
    const cashRed = assets.get("drop_cash_red");
    for (const g of this.gems) {
      if (g.x < camX - 24 || g.x > camX + W + 24 || g.y < camY - 24 || g.y > camY + H + 24) continue;
      const img = g.tier === 2 ? cashRed : g.tier === 1 ? cashGold : cashGreen;
      if (img) {
        ctx.imageSmoothingEnabled = false;
        const sz = g.tier === 2 ? 22 : g.tier === 1 ? 18 : 15;
        ctx.drawImage(img, g.x - sz / 2, g.y - sz / 2, sz, sz);
      } else {
        ctx.fillStyle = g.tier === 2 ? "#ff6884" : g.tier === 1 ? "#ffe066" : "#5ef2a8";
        ctx.fillRect(g.x - 5, g.y - 4, 10, 8);
      }
    }

    // 3. 补给道具 & 黄金超武宝箱（真像素图标）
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
        const g = ctx.createRadialGradient(0, 0, 6, 0, 0, 44);
        g.addColorStop(0, "rgba(255, 224, 90, 0.85)");
        g.addColorStop(1, "rgba(255, 160, 40, 0)");
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(0, 0, 44, 0, Math.PI * 2); ctx.fill();
      }
      if (img) {
        ctx.imageSmoothingEnabled = false;
        const sz = pk.kind === "chest" ? 38 : 28;
        ctx.drawImage(img, -sz / 2, -sz / 2, sz, sz);
      } else {
        ctx.fillStyle = pk.kind === "chest" ? "#f4be5e" : "#72f5b4";
        ctx.fillRect(-14, -12, 28, 24);
      }
      if (pk.kind === "chest") {
        ctx.fillStyle = "#fff5be";
        ctx.font = "bold 11px Microsoft YaHei, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("★ 超武宝箱", 0, -24);
      }
      ctx.restore();
    }

    // 4. 翻滚残影 & 地面武器特效前置（大饼/结界）
    for (const ai of this.afterimages) {
      ctx.save();
      ctx.globalAlpha = ai.alpha * 0.45;
      ctx.fillStyle = "#d92b44";
      ctx.beginPath(); ctx.ellipse(ai.x, ai.y - 24, 16, 24, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // 5. 地图龙小弟 NPC（带青色光环与问号气泡）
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
      } else {
        ctx.fillStyle = "#5ef2a8";
        ctx.fillRect(-14, -44, 28, 44);
      }
      ctx.fillStyle = "#5ef2a8";
      ctx.font = "bold 11px Microsoft YaHei, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("龙小弟(靠近互动)", 0, -58);
      ctx.restore();
    }

    // 6. Y 轴排序：街景物件、敌人、玩家、随行龙小弟！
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
        } else {
          ctx.fillStyle = "#5ef2a8"; ctx.fillRect(-10, -34, 20, 34);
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
        } else {
          ctx.fillStyle = "#6c4539"; ctx.fillRect(pr.x - 18, pr.y - 44, 36, 44);
        }
        ctx.restore();
      } else if (item.kind === "obs") {
        const ob = item.ref;
        const img = assets.get(ob.kind === "lamp" ? "prop_lamp" : "prop_barricade");
        ctx.save();
        if (ob.kind === "lamp") {
          const g = ctx.createRadialGradient(ob.x, ob.y - 42, 8, ob.x, ob.y - 16, 110);
          g.addColorStop(0, "rgba(255, 210, 120, 0.22)");
          g.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(ob.x, ob.y - 16, 110, 0, Math.PI * 2); ctx.fill();
        }
        ctx.imageSmoothingEnabled = false;
        if (img) {
          const dh = ob.kind === "lamp" ? 86 : 46;
          const dw = (img.width / img.height) * dh;
          ctx.drawImage(img, ob.x - dw / 2, ob.y - dh + 6, dw, dh);
        } else {
          ctx.fillStyle = "#3a425c"; ctx.fillRect(ob.x - 14, ob.y - 36, 28, 36);
        }
        ctx.restore();
      } else {
        this.drawEnemy(ctx, item.ref);
      }
    }

    // 7. 全部 12 武器特效层
    renderWeaponEffects(ctx, this);

    // 8. 敌方弹幕 & Boss 实锤雷柱
    for (const pr of this.enemyProjs) {
      ctx.save();
      ctx.translate(pr.x, pr.y);
      ctx.fillStyle = pr.kind === "chat" ? "#7ce0ff" : pr.kind === "iron_ball" ? "#ff5e3a" : "#ff445c";
      ctx.beginPath(); ctx.arc(0, 0, pr.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#fff6dc"; ctx.lineWidth = 2; ctx.stroke();
      ctx.restore();
    }

    for (const bm of this.bossBeams) {
      ctx.save();
      if (bm.warn > 0) {
        ctx.fillStyle = "rgba(255, 68, 92, 0.25)";
        ctx.beginPath(); ctx.arc(bm.x, bm.y, bm.r, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "#ffe066"; ctx.lineWidth = 2.5; ctx.stroke();
        ctx.beginPath(); ctx.arc(bm.x, bm.y, bm.r * bm.warn, 0, Math.PI * 2);
        ctx.strokeStyle = "#ff445c"; ctx.stroke();
      } else {
        ctx.fillStyle = "rgba(255, 58, 86, 0.78)";
        ctx.fillRect(bm.x - bm.r * 0.65, bm.y - 520, bm.r * 1.3, 520);
        ctx.fillStyle = "#fff6db";
        ctx.fillRect(bm.x - bm.r * 0.28, bm.y - 520, bm.r * 0.56, 520);
      }
      ctx.restore();
    }

    // 9. 粒子与飘字
    for (const pt of this.particles) {
      ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
    }
    ctx.globalAlpha = 1;

    for (const ft of this.floatTexts) {
      ctx.save();
      ctx.globalAlpha = clamp(ft.life / ft.maxLife, 0, 1);
      ctx.font = ft.big ? "bold 16px Microsoft YaHei, sans-serif" : "bold 12px Microsoft YaHei, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#000";
      ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }

    ctx.restore();

    // 屏幕边缘指向标：Boss、宝箱、地图龙小弟
    for (const b of this.activeBosses) {
      if (!b.dead) this.drawOffscreenIndicator(ctx, b, "#ff3b52", "BOSS", W, H, camX, camY);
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
    // 冲锋红线预警
    if (e.chargePrep > 0) {
      ctx.save();
      ctx.strokeStyle = "rgba(255, 64, 88, 0.78)";
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(e.x, e.y - 16);
      ctx.lineTo(e.x + e.chargeDirX * 220, e.y - 16 + e.chargeDirY * 220);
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
    } else if (e.isElite) {
      ctx.strokeStyle = "rgba(255, 92, 54, 0.9)";
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(0, -e.drawH * 0.45, e.r * 1.32, 0, Math.PI * 2); ctx.stroke();
    }

    const bob = Math.sin(this.time * 10 + e.x * 0.05) * 2.5;
    const flip = e.facing > 0 ? -1 : 1;
    ctx.translate(0, bob);
    ctx.scale(flip, 1);
    ctx.imageSmoothingEnabled = false;

    const sprKey = e.isBoss ? (e.phase === 2 ? e.p2Sprite : e.p1Sprite) : e.sprite;
    const img = assets.get(sprKey);
    const h = e.drawH * (e.isBoss && e.phase === 2 ? 1.15 : 1);
    if (e.hitFlash > 0) {
      ctx.filter = "brightness(2.35) contrast(1.15)";
    }
    if (img) {
      const w = (img.width / img.height) * h;
      ctx.drawImage(img, -w / 2, -h + 4, w, h);
    } else {
      ctx.fillStyle = e.isElite ? "#ff9848" : "#e03647";
      ctx.fillRect(-e.r, -h, e.r * 2, h);
    }
    ctx.restore();

    // 精英怪小血条
    if (e.isElite && !e.isBoss && e.hp < e.maxHp) {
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
    ctx.beginPath(); ctx.arc(0, 0, 18, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#fff8dc"; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = "#0e1017";
    ctx.font = "bold 10px Microsoft YaHei, sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(label, 0, 1);
    ctx.restore();
  }
}
