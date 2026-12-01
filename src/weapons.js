// 18 大主动武器 + 18 大超武全自动发射
// 吸血鬼幸存者级性能优化：溢出弹数全部转化为高额单发伤害（绝不靠堆数量卡顿！）
// 极细清爽防晃眼特效：所有攻击特效保持紧凑小巧、不随范围膨胀，身周极细光环旋转！

import { sound } from "./audio.js";
import { assets } from "./assets.js";
import { WEAPONS } from "./data.js";

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function distSq(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

// 超武突破以提升单发高额伤害为主（+30%/级），冷却平缓封顶避免后期高频刷实体卡顿！
function getOverMult(w) {
  return 1 + (w.overLv || 0) * 0.3;
}

function getOverCd(w) {
  return Math.max(0.72, Math.pow(0.96, w.overLv || 0));
}

// 核心优化：严格限制单次发射/生成数量，溢出数量 100% 转化为更高单发伤害！
function capCountWithDmg(desiredCount, maxCount, baseDmg) {
  const count = Math.max(1, Math.min(desiredCount, maxCount));
  const dmg = desiredCount > maxCount ? Math.round(baseDmg * (desiredCount / maxCount)) : baseDmg;
  return { count, dmg };
}

const MAX_ACTIVE_PROJECTILES = 68;

export function updateAllWeapons(eng, dt) {
  const p = eng.player;
  const st = eng._st || eng.getStats();

  // 1. 双面黑心斩 / 血债断情灭世斩（紧凑极细锐利弧斩）
  if (eng.weapons.blade) {
    const w = eng.weapons.blade;
    w.cd -= dt;
    if (w.cd <= 0) {
      const def = WEAPONS.blade;
      w.cd = (w.evolved ? 0.68 * getOverCd(w) : def.baseCd * Math.pow(0.92, w.lv - 1)) * st.cdMult;
      const baseDmg = Math.round((w.evolved ? 84 * getOverMult(w) : def.baseDmg * (1 + (w.lv - 1) * 0.27)) * st.dmgMult);
      const hitRad = (w.evolved ? 148 : def.baseArea * (1 + Math.min(5, w.lv - 1) * 0.06)) * Math.min(1.35, st.areaMult);
      sound.playSlash();
      if (w.evolved) {
        const { dmg } = capCountWithDmg(2 + Math.floor(st.bonusProj * 0.5), 1, baseDmg);
        eng.spawnSlash(p.x, p.y - 20, 0, Math.PI * 2, hitRad, dmg, "blade", true);
      } else {
        const desiredDirs = w.lv >= 4 ? 4 : (w.lv >= 2 || st.bonusProj >= 1 ? 2 : 1);
        const { count, dmg } = capCountWithDmg(desiredDirs + Math.floor(st.bonusProj * 0.4), 2, baseDmg);
        const baseAng = p.facing > 0 ? 0 : Math.PI;
        eng.spawnSlash(p.x + p.facing * 20, p.y - 20, baseAng - 1.0, baseAng + 1.0, hitRad, dmg, "blade", false);
        if (count >= 2) {
          const backAng = p.facing > 0 ? Math.PI : 0;
          eng.spawnSlash(p.x - p.facing * 20, p.y - 20, backAng - 1.0, backAng + 1.0, hitRad * 0.92, dmg, "blade", false);
        }
      }
    }
  }

  // 2. 飞旋假良心报 / 全网洗白头条风暴（细环旋转 + 紧凑小飞镖，绝不膨胀）
  if (eng.weapons.paper) {
    const w = eng.weapons.paper;
    const desiredOrbs = w.evolved ? 6 + Math.floor((w.overLv || 0) / 2) + st.bonusProj : 1 + w.lv + st.bonusProj;
    const baseDmg = Math.round((w.evolved ? 56 * getOverMult(w) : WEAPONS.paper.baseDmg * (1 + (w.lv - 1) * 0.28)) * st.dmgMult);
    const { count: orbCount, dmg } = capCountWithDmg(desiredOrbs, w.evolved ? 5 : 4, baseDmg);
    const radius = Math.min(110, (w.evolved ? 94 : 66 + Math.min(4, w.lv) * 5) * Math.min(1.22, st.areaMult));
    const speed = w.evolved ? 5.2 : 3.2 + w.lv * 0.28;

    if (w.evolved) {
      w.activeTimer = 99;
    } else if ((w.activeTimer || 0) > 0) {
      w.activeTimer -= dt;
    } else {
      w.cd -= dt;
      if (w.cd <= 0) {
        w.activeTimer = WEAPONS.paper.baseDur + w.lv * 0.26;
        w.cd = Math.max(0.85, WEAPONS.paper.baseCd * st.cdMult - 0.2 * w.lv);
      }
    }

    if ((w.activeTimer || 0) > 0) {
      w.angle = (w.angle || 0) + speed * dt;
      eng.orbits.length = 0;
      for (let i = 0; i < orbCount; i++) {
        const a = w.angle + (i / orbCount) * Math.PI * 2;
        const ox = p.x + Math.cos(a) * radius;
        const oy = p.y - 18 + Math.sin(a) * radius;
        eng.orbits.push({ x: ox, y: oy, r: 9, evolved: w.evolved, angle: a, ringR: radius });
        eng.damageInCircle(ox, oy, w.evolved ? 32 : 24, dmg, "paper", 130, 0.24);
        if (w.evolved || w.lv >= 4) {
          for (let j = 0; j < eng.enemyProjs.length; j++) {
            const ep = eng.enemyProjs[j];
            if (!ep.eliteBullet && ep.life > 0 && distSq(ox, oy, ep.x, ep.y) < 28 * 28) ep.life = 0;
          }
        }
      }
    } else {
      eng.orbits.length = 0;
    }
  } else {
    eng.orbits.length = 0;
  }

  // 3. 造谣截图飞弹 / 百万水军连珠激光炮（限制弹数，单发超高伤害）
  if (eng.weapons.phone) {
    const w = eng.weapons.phone;
    w.cd -= dt;
    if (w.cd <= 0 && eng.enemies.length > 0 && eng.projectiles.length < MAX_ACTIVE_PROJECTILES) {
      w.cd = (w.evolved ? 0.28 * getOverCd(w) : WEAPONS.phone.baseCd * Math.pow(0.92, w.lv - 1)) * st.cdMult;
      const desiredShots = w.evolved ? 2 + Math.floor(st.bonusProj * 0.8) : 1 + Math.floor(w.lv / 2) + st.bonusProj;
      const baseDmg = Math.round((w.evolved ? 62 * getOverMult(w) : WEAPONS.phone.baseDmg * (1 + (w.lv - 1) * 0.26)) * st.dmgMult);
      const { count: shots, dmg } = capCountWithDmg(desiredShots, w.evolved ? 2 : 3, baseDmg);
      const pierce = w.evolved ? 5 : w.lv >= 6 ? 3 : w.lv >= 3 ? 2 : 1;
      const targets = eng.findNearestEnemies(p.x, p.y, shots, w.lv >= 6 || w.evolved);
      for (let i = 0; i < shots; i++) {
        const tgt = targets[i % Math.max(1, targets.length)];
        const ang = tgt ? Math.atan2(tgt.y - p.y, tgt.x - p.x) + (i - (shots - 1) / 2) * 0.08 : (p.facing > 0 ? 0 : Math.PI);
        const spd = (w.evolved ? 720 : 540) * st.projSpdMult;
        eng.projectiles.push({
          weaponId: "phone",
          kind: w.evolved ? "phone_evo" : "phone",
          x: p.x,
          y: p.y - 20,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          r: 8,
          dmg,
          pierce,
          hitSet: new Set(),
          life: 1.5,
        });
      }
    }
  }

  // 4. 空头大饼毒阵 / 庞氏骗局炼狱熔岩（场上最多 5 圈，细边不遮挡，单跳伤害大涨）
  if (eng.weapons.pie) {
    const w = eng.weapons.pie;
    w.cd -= dt;
    if (w.cd <= 0) {
      w.cd = (w.evolved ? 2.2 * getOverCd(w) : WEAPONS.pie.baseCd * Math.pow(0.92, w.lv - 1)) * st.cdMult;
      const desired = w.evolved ? 3 + st.bonusProj : 1 + Math.floor(w.lv / 2) + st.bonusProj;
      const baseDmg = Math.round((w.evolved ? 48 * getOverMult(w) : WEAPONS.pie.baseDmg * (1 + (w.lv - 1) * 0.28)) * st.dmgMult);
      const { count, dmg } = capCountWithDmg(desired, 2, baseDmg);
      const hitRad = (w.evolved ? 105 : 64 + Math.min(5, w.lv) * 6) * Math.min(1.25, st.areaMult);
      const visRad = Math.min(72, hitRad * 0.72);
      for (let i = 0; i < count; i++) {
        if (eng.zones.length >= 5) eng.zones.shift();
        const a = Math.random() * Math.PI * 2;
        const d = 82 + Math.random() * 170;
        eng.zones.push({
          weaponId: "pie",
          x: p.x + Math.cos(a) * d,
          y: p.y + Math.sin(a) * d,
          r: hitRad,
          visR: visRad,
          dmg,
          tick: 0,
          rot: Math.random() * 6,
          life: w.evolved ? 4.4 : 3.0 + w.lv * 0.22,
          maxLife: w.evolved ? 4.4 : 3.0 + w.lv * 0.22,
          evolved: w.evolved,
        });
      }
    }
  }

  // 5. 回旋空头支票 / 无限连环欠条锯盘（小巧锋利，上限 3 枚，溢出转伤害）
  if (eng.weapons.check) {
    const w = eng.weapons.check;
    w.cd -= dt;
    if (w.cd <= 0 && eng.projectiles.length < MAX_ACTIVE_PROJECTILES) {
      w.cd = (w.evolved ? 1.1 * getOverCd(w) : WEAPONS.check.baseCd * Math.pow(0.93, w.lv - 1)) * st.cdMult;
      const desired = w.evolved ? 3 + st.bonusProj : 1 + Math.floor(w.lv / 2) + st.bonusProj;
      const baseDmg = Math.round((w.evolved ? 94 * getOverMult(w) : WEAPONS.check.baseDmg * (1 + (w.lv - 1) * 0.27)) * st.dmgMult);
      const { count, dmg } = capCountWithDmg(desired, 3, baseDmg);
      const nearest = eng.findNearestEnemies(p.x, p.y, count);
      for (let i = 0; i < count; i++) {
        const tgt = nearest[i % Math.max(1, nearest.length)];
        const ang = tgt ? Math.atan2(tgt.y - p.y, tgt.x - p.x) : Math.random() * Math.PI * 2;
        const spd = 470 * st.projSpdMult;
        eng.projectiles.push({
          weaponId: "check",
          kind: w.evolved ? "check_evo" : "check",
          boomerang: true,
          x: p.x,
          y: p.y - 20,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          dirX: Math.cos(ang),
          dirY: Math.sin(ang),
          r: w.evolved ? 18 : 13,
          visR: 10,
          dmg,
          pierce: 999,
          hitCooldowns: new Map(),
          life: 2.1,
        });
      }
    }
  }

  // 6. 毒誓反噬天雷 / 满门发誓天劫连雷（细锐闪电，上限 4 道，单道超高伤）
  if (eng.weapons.vow) {
    const w = eng.weapons.vow;
    w.cd -= dt;
    if (w.cd <= 0 && eng.enemies.length > 0) {
      w.cd = (w.evolved ? 1.25 * getOverCd(w) : WEAPONS.vow.baseCd * Math.pow(0.92, w.lv - 1)) * st.cdMult;
      const desired = w.evolved ? 5 + st.bonusProj : 1 + Math.ceil(w.lv * 0.7) + st.bonusProj;
      const baseDmg = Math.round((w.evolved ? 158 * getOverMult(w) : WEAPONS.vow.baseDmg * (1 + (w.lv - 1) * 0.29)) * st.dmgMult);
      const { count: strikes, dmg } = capCountWithDmg(desired, w.evolved ? 4 : 3, baseDmg);
      const hitRad = (w.evolved ? 86 : 58 + Math.min(5, w.lv) * 4) * Math.min(1.25, st.areaMult);
      const visible = eng.findVisibleEnemies(p.x, p.y, eng.viewW * 0.54, eng.viewH * 0.54);
      if (visible.length > 0) {
        sound.playThunder();
        for (let i = 0; i < strikes; i++) {
          const tgt = visible[Math.floor(Math.random() * visible.length)];
          if (!tgt || tgt.dead) continue;
          if (eng.lightnings.length < 8) {
            eng.lightnings.push({ x: tgt.x, y: tgt.y, r: 24, life: 0.22, maxLife: 0.22, evolved: w.evolved });
          }
          eng.damageInCircle(tgt.x, tgt.y, hitRad, dmg, "vow", 75, 0);
        }
      }
    }
  }

  // 7. QQ群土皇帝禁言结界 / 一言堂禁言绝域（极细旋转外环，不糊屏）
  if (eng.weapons.qqdomain) {
    const w = eng.weapons.qqdomain;
    w.cd -= dt;
    if (w.cd <= 0) {
      w.cd = (w.evolved ? 0.62 * getOverCd(w) : WEAPONS.qqdomain.baseCd * Math.pow(0.92, w.lv - 1)) * st.cdMult;
      const hitRad = (w.evolved ? 168 : 106 + Math.min(5, w.lv) * 11) * Math.min(1.28, st.areaMult);
      const dmg = Math.round((w.evolved ? 52 * getOverMult(w) : WEAPONS.qqdomain.baseDmg * (1 + (w.lv - 1) * 0.28)) * st.dmgMult);
      if (eng.domainWaves.length < 3) {
        eng.domainWaves.push({ x: p.x, y: p.y - 16, r: Math.min(115, hitRad * 0.72), evolved: w.evolved, life: 0.34, maxLife: 0.34 });
      }
      eng.damageInCircle(p.x, p.y - 16, hitRad, dmg, "qqdomain", w.lv >= 4 || w.evolved ? 110 : 35, 0, (e) => {
        if (!e.isBoss) {
          e.slowTimer = Math.max(e.slowTimer, (w.evolved ? 1.15 : 0.7) * st.ccMult);
          if ((w.lv >= 3 || w.evolved) && !e.namedElite && !e.mechanic) {
            e.stunTimer = Math.max(e.stunTimer, (w.evolved ? 0.48 : 0.32) * st.ccMult);
          }
        }
      });
      eng.hitPropsInCircle(p.x, p.y, hitRad, dmg);
    }
  }

  // 8. 一键拉黑红叹号墙 / 绝对孤岛拉黑矩阵（细薄轨道护盾环，紧凑不挡人）
  if (eng.weapons.blockwall) {
    const w = eng.weapons.blockwall;
    const desired = w.evolved ? 5 + st.bonusProj : 1 + Math.ceil(w.lv * 0.55) + st.bonusProj;
    const baseDmg = Math.round((w.evolved ? 62 * getOverMult(w) : WEAPONS.blockwall.baseDmg * (1 + (w.lv - 1) * 0.27)) * st.dmgMult);
    const { count, dmg } = capCountWithDmg(desired, w.evolved ? 5 : 4, baseDmg);
    const radius = Math.min(92, (w.evolved ? 82 : 68) * Math.min(1.18, st.areaMult));

    w.angle = (w.angle || 0) + (w.evolved ? 2.6 : 1.9) * dt;
    if (w.evolved) w.activeTimer = 99;
    else if ((w.activeTimer || 0) > 0) w.activeTimer -= dt;
    else {
      w.cd -= dt;
      if (w.cd <= 0) {
        w.activeTimer = 3.2 + w.lv * 0.28;
        w.cd = Math.max(0.9, WEAPONS.blockwall.baseCd * st.cdMult - w.lv * 0.2);
      }
    }

    if ((w.activeTimer || 0) > 0) {
      eng.blockWalls.length = 0;
      for (let i = 0; i < count; i++) {
        const a = w.angle + (i / count) * Math.PI * 2;
        const bx = p.x + Math.cos(a) * radius;
        const by = p.y - 18 + Math.sin(a) * radius;
        eng.blockWalls.push({ x: bx, y: by, ang: a, evolved: w.evolved, r: 10, ringR: radius });
        for (let j = 0; j < eng.enemyProjs.length; j++) {
          const ep = eng.enemyProjs[j];
          if (ep.life > 0 && !ep.abyssBullet && distSq(bx, by, ep.x, ep.y) < 32 * 32) {
            ep.life = 0;
            sound.playBlock();
          }
        }
        eng.damageInCircle(bx, by, w.evolved ? 32 : 25, dmg, "blockwall", w.evolved ? 220 : 180, 0.28);
      }
    } else {
      eng.blockWalls.length = 0;
    }
  } else {
    eng.blockWalls.length = 0;
  }

  // 9. 白嫖礼物回旋匣 / 忘恩负义爆破魔匣（精简枚数，单发巨伤）
  if (eng.weapons.giftbox) {
    const w = eng.weapons.giftbox;
    w.cd -= dt;
    if (w.cd <= 0 && eng.thrownBombs.length < 10) {
      w.cd = (w.evolved ? 1.55 * getOverCd(w) : WEAPONS.giftbox.baseCd * Math.pow(0.92, w.lv - 1)) * st.cdMult;
      const desired = w.evolved ? 3 + st.bonusProj : 1 + Math.floor(w.lv / 2) + st.bonusProj;
      const baseDmg = Math.round((w.evolved ? 116 * getOverMult(w) : WEAPONS.giftbox.baseDmg * (1 + (w.lv - 1) * 0.28)) * st.dmgMult);
      const { count, dmg } = capCountWithDmg(desired, 2, baseDmg);
      const targets = eng.findHighPriorityEnemies(p.x, p.y, 540, count);
      for (let i = 0; i < count; i++) {
        const tgt = targets[i % Math.max(1, targets.length)];
        const tx = tgt ? tgt.x : p.x + (Math.random() - 0.5) * 240;
        const ty = tgt ? tgt.y : p.y + (Math.random() - 0.5) * 200;
        eng.thrownBombs.push({
          sx: p.x, sy: p.y - 24,
          tx, ty,
          targetRef: tgt || null,
          t: 0, dur: 0.36,
          r: (w.evolved ? 96 : 74 + Math.min(5, w.lv) * 4) * Math.min(1.25, st.areaMult),
          dmg,
          splitCount: w.evolved ? 2 : w.lv >= 4 ? 1 : 0,
          evolved: w.evolved,
        });
      }
    }
  }

  // 10. 『杀死了过去的自己』小作文风暴 / 反向造谣洗白大字报（细小透明弧刃）
  if (eng.weapons.essay) {
    const w = eng.weapons.essay;
    w.cd -= dt;
    if (w.cd <= 0 && eng.projectiles.length < MAX_ACTIVE_PROJECTILES) {
      w.cd = (w.evolved ? 1.55 * getOverCd(w) : WEAPONS.essay.baseCd * Math.pow(0.92, w.lv - 1)) * st.cdMult;
      const desired = w.evolved ? 4 + st.bonusProj : (w.lv >= 4 ? 3 : w.lv >= 2 ? 2 : 1) + Math.floor(st.bonusProj * 0.5);
      const baseDmg = Math.round((w.evolved ? 78 * getOverMult(w) : WEAPONS.essay.baseDmg * (1 + (w.lv - 1) * 0.27)) * st.dmgMult);
      const { count: waves, dmg } = capCountWithDmg(desired, w.evolved ? 4 : 2, baseDmg);
      if (w.evolved || w.lv >= 3) {
        p.shield = Math.min(55, Math.max(p.shield || 0, w.evolved ? 30 : 14 + w.lv));
      }
      const baseAng = p.facing > 0 ? 0 : Math.PI;
      for (let i = 0; i < waves; i++) {
        const ang = w.evolved
          ? (i / waves) * Math.PI * 2 + (w.spin || 0)
          : baseAng + (i === 1 ? Math.PI : 0);
        const spd = (w.evolved ? 410 : 340) * st.projSpdMult;
        eng.projectiles.push({
          weaponId: "essay",
          kind: w.evolved ? "essay_evo" : "essay",
          x: p.x,
          y: p.y - 20,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          r: w.evolved ? 26 : 20,
          visR: 15,
          dmg,
          pierce: 99,
          hitSet: new Set(),
          life: 1.3,
        });
      }
      w.spin = (w.spin || 0) + 0.55;
    }
  }

  // 11. 背后背刺热心同事刃 / 无声背刺影杀连斩（零弹幕负担，专克 Boss 与机制怪！）
  if (eng.weapons.backstab) {
    const w = eng.weapons.backstab;
    w.cd -= dt;
    if (w.cd <= 0 && eng.enemies.length > 0) {
      w.cd = (w.evolved ? 0.92 * getOverCd(w) : WEAPONS.backstab.baseCd * Math.pow(0.91, w.lv - 1)) * st.cdMult;
      const desired = w.evolved ? 6 + st.bonusProj : 1 + Math.floor(w.lv / 2) + st.bonusProj;
      const baseDmg = Math.round((w.evolved ? 148 * getOverMult(w) : WEAPONS.backstab.baseDmg * (1 + (w.lv - 1) * 0.28)) * st.dmgMult);
      const { count: hits, dmg } = capCountWithDmg(desired, w.evolved ? 5 : 3, baseDmg);
      const cands = eng.findHighPriorityEnemies(p.x, p.y, 560, hits);
      if (cands.length > 0) {
        sound.playBackstab();
        for (let i = 0; i < cands.length; i++) {
          const tgt = cands[i];
          const wasAlive = !tgt.dead;
          eng.hitEnemy(tgt, dmg, "backstab", 30, true);
          if (eng.backstabFlashes.length < 10) {
            eng.backstabFlashes.push({
              x: tgt.x,
              y: tgt.y - tgt.drawH * 0.45,
              evolved: w.evolved,
              life: 0.2,
              maxLife: 0.2,
            });
          }
          if (wasAlive && tgt.dead && (w.lv >= 4 || w.evolved)) {
            p.hp = Math.min(p.maxHp, p.hp + (w.evolved ? 2.5 : 1.2));
          }
        }
      }
    }
  }

  // 12. 新圈子拉人喇叭 / 龙小弟狂热冲锋军团（严格限制召唤数 <= 6，高额单爆伤）
  if (eng.weapons.megaphone) {
    const w = eng.weapons.megaphone;
    w.cd -= dt;
    if (w.cd <= 0 && eng.summons.length < 6) {
      w.cd = (w.evolved ? 1.7 * getOverCd(w) : WEAPONS.megaphone.baseCd * Math.pow(0.92, w.lv - 1)) * st.cdMult;
      const desired = w.evolved ? 5 + st.bonusProj : 1 + Math.floor((w.lv + 1) / 2) + st.bonusProj;
      const baseDmg = Math.round((w.evolved ? 112 * getOverMult(w) : WEAPONS.megaphone.baseDmg * (1 + (w.lv - 1) * 0.28)) * st.dmgMult * st.minionDmgMult);
      const { count, dmg } = capCountWithDmg(desired, 3, baseDmg);
      const rad = (w.evolved ? 78 : 54 + Math.min(5, w.lv) * 4) * Math.min(1.22, st.areaMult);
      for (let i = 0; i < count; i++) {
        if (eng.summons.length >= 6) break;
        const ang = (i / count) * Math.PI * 2 + Math.random() * 0.5;
        eng.summons.push({
          x: p.x + Math.cos(ang) * 26,
          y: p.y + Math.sin(ang) * 26,
          vx: Math.cos(ang) * 280,
          vy: Math.sin(ang) * 280,
          dmg,
          rad,
          evolved: w.evolved,
          trailCd: 0.22,
          life: 2.2,
        });
      }
    }
  }

  // 13. 蹭展山寨Cos假发刃 / 照骗百万P图幻影阵（上限 3 束，连跳高增伤）
  if (eng.weapons.coswig) {
    const w = eng.weapons.coswig;
    w.cd -= dt;
    if (w.cd <= 0 && eng.enemies.length > 0 && eng.projectiles.length < MAX_ACTIVE_PROJECTILES) {
      w.cd = (w.evolved ? 0.95 * getOverCd(w) : WEAPONS.coswig.baseCd * Math.pow(0.92, w.lv - 1)) * st.cdMult;
      const desired = w.evolved ? 5 + st.bonusProj : 1 + Math.ceil(w.lv * 0.5) + st.bonusProj;
      const baseDmg = Math.round((w.evolved ? 72 * getOverMult(w) : WEAPONS.coswig.baseDmg * (1 + (w.lv - 1) * 0.27)) * st.dmgMult);
      const { count, dmg } = capCountWithDmg(desired, 3, baseDmg);
      const bounces = w.evolved ? 6 : 2 + Math.floor(w.lv * 0.5);
      const targets = eng.findNearestEnemies(p.x, p.y, count);
      for (let i = 0; i < count; i++) {
        const tgt = targets[i % Math.max(1, targets.length)];
        const ang = tgt ? Math.atan2(tgt.y - p.y, tgt.x - p.x) : Math.random() * Math.PI * 2;
        const spd = (w.evolved ? 640 : 500) * st.projSpdMult;
        eng.projectiles.push({
          weaponId: "coswig",
          kind: w.evolved ? "coswig_evo" : "coswig",
          bouncing: true,
          bouncesLeft: bounces,
          rampDmg: w.lv >= 6 || w.evolved,
          speed: spd,
          x: p.x,
          y: p.y - 20,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          r: 9,
          dmg,
          pierce: bounces + 1,
          hitSet: new Set(),
          life: 2.2,
        });
      }
    }
  }

  // 14. 白嫖场照闪光雷 / 全场盲拍爆闪矩阵（极细小闪环，不刺眼！）
  if (eng.weapons.flashcam) {
    const w = eng.weapons.flashcam;
    w.cd -= dt;
    if (w.cd <= 0 && eng.enemies.length > 0) {
      w.cd = (w.evolved ? 1.4 * getOverCd(w) : WEAPONS.flashcam.baseCd * Math.pow(0.91, w.lv - 1)) * st.cdMult;
      const desired = w.evolved ? 4 + st.bonusProj : 1 + Math.floor(w.lv / 2) + st.bonusProj;
      const baseDmg = Math.round((w.evolved ? 96 * getOverMult(w) : WEAPONS.flashcam.baseDmg * (1 + (w.lv - 1) * 0.27)) * st.dmgMult);
      const { count: bursts, dmg } = capCountWithDmg(desired, 3, baseDmg);
      const hitRad = (w.evolved ? 98 : 72 + Math.min(5, w.lv) * 5) * Math.min(1.22, st.areaMult);
      const targets = eng.findNearestEnemies(p.x, p.y, bursts, true);
      if (targets.length > 0) {
        sound.playBlock();
        for (let i = 0; i < Math.min(bursts, targets.length); i++) {
          const tgt = targets[i];
          if (eng.flashRings.length < 6) {
            eng.flashRings.push({ x: tgt.x, y: tgt.y - 12, r: 34, evolved: w.evolved, life: 0.26, maxLife: 0.26 });
          }
          if (w.evolved || w.lv >= 5) {
            for (let j = 0; j < eng.enemyProjs.length; j++) {
              const ep = eng.enemyProjs[j];
              if (!ep.eliteBullet && ep.life > 0 && distSq(tgt.x, tgt.y - 12, ep.x, ep.y) <= hitRad * hitRad) ep.life = 0;
            }
          }
          eng.damageInCircle(tgt.x, tgt.y - 12, hitRad, dmg, "flashcam", 55, 0, (e) => {
            if (!e.isBoss) {
              e.slowTimer = Math.max(e.slowTimer, 1.0 * st.ccMult);
              if ((w.lv >= 3 || w.evolved) && !e.namedElite && !e.mechanic) {
                e.stunTimer = Math.max(e.stunTimer, (w.evolved ? 0.72 : 0.45) * st.ccMult);
              }
            }
          });
        }
      }
    }
  }

  // 15. 漫展逃票回旋通票 / 无限蹭展彩虹环绕刃（小巧细刃，上限 4 枚）
  if (eng.weapons.ticket) {
    const w = eng.weapons.ticket;
    w.cd -= dt;
    if (w.cd <= 0 && eng.projectiles.length < MAX_ACTIVE_PROJECTILES) {
      w.cd = (w.evolved ? 1.2 * getOverCd(w) : WEAPONS.ticket.baseCd * Math.pow(0.92, w.lv - 1)) * st.cdMult;
      const desired = w.evolved ? 6 + st.bonusProj : 1 + Math.ceil(w.lv * 0.5) + st.bonusProj;
      const baseDmg = Math.round((w.evolved ? 86 * getOverMult(w) : WEAPONS.ticket.baseDmg * (1 + (w.lv - 1) * 0.27)) * st.dmgMult);
      const { count, dmg } = capCountWithDmg(desired, w.evolved ? 4 : 3, baseDmg);
      const baseSpin = (w.spin || 0);
      w.spin = baseSpin + 0.7;
      for (let i = 0; i < count; i++) {
        const ang = baseSpin + (i / count) * Math.PI * 2;
        const spd = (w.evolved ? 520 : 420) * st.projSpdMult;
        eng.projectiles.push({
          weaponId: "ticket",
          kind: w.evolved ? "ticket_evo" : "ticket",
          spiral: true,
          turnRate: (i % 2 === 0 ? 1 : -1) * (w.evolved ? 2.4 : 1.85),
          x: p.x,
          y: p.y - 20,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          r: 13,
          visR: 9,
          dmg,
          pierce: 999,
          hitCooldowns: new Map(),
          boomerang: true,
          dirX: 0,
          dirY: 0,
          life: 1.75,
        });
      }
    }
  }

  // 16. 反手举报脉冲枪 / 全网反向控评脉冲枪（极细精准射线，上限 3 道）
  if (eng.weapons.reportbeam) {
    const w = eng.weapons.reportbeam;
    w.cd -= dt;
    if (w.cd <= 0 && eng.enemies.length > 0) {
      w.cd = (w.evolved ? 0.8 * getOverCd(w) : WEAPONS.reportbeam.baseCd * Math.pow(0.91, w.lv - 1)) * st.cdMult;
      const desired = w.evolved ? 5 + st.bonusProj : 1 + Math.floor(w.lv / 2) + st.bonusProj;
      const baseDmg = Math.round((w.evolved ? 122 * getOverMult(w) : WEAPONS.reportbeam.baseDmg * (1 + (w.lv - 1) * 0.29)) * st.dmgMult);
      const { count: beams, dmg } = capCountWithDmg(desired, 3, baseDmg);
      const targets = eng.findNearestEnemies(p.x, p.y, beams, true);
      if (targets.length > 0) {
        sound.playSlash();
        const beamLen = 500;
        for (let i = 0; i < beams; i++) {
          const tgt = targets[i % targets.length];
          const ang = Math.atan2(tgt.y - 16 - (p.y - 20), tgt.x - p.x) + (i >= targets.length ? (i - targets.length + 1) * 0.25 : 0);
          const x1 = p.x;
          const y1 = p.y - 20;
          const x2 = x1 + Math.cos(ang) * beamLen;
          const y2 = y1 + Math.sin(ang) * beamLen;
          if (eng.laserBeams.length < 8) {
            eng.laserBeams.push({ x1, y1, x2, y2, evolved: w.evolved, life: 0.16, maxLife: 0.16 });
          }

          const dx = x2 - x1;
          const dy = y2 - y1;
          const len2 = dx * dx + dy * dy || 1;
          for (let j = 0; j < eng.enemies.length; j++) {
            const e = eng.enemies[j];
            if (e.dead) continue;
            const t = clamp(((e.x - x1) * dx + (e.y - 16 - y1) * dy) / len2, 0, 1);
            const px = x1 + t * dx;
            const py = y1 + t * dy;
            const hitR = (w.evolved ? 20 : 15) + e.r;
            if (distSq(px, py, e.x, e.y - 16) <= hitR * hitR) {
              const bonus = (w.lv >= 3 || w.evolved) && (e.ranged || e.namedElite || e.mechanic) ? 1.35 : 1;
              eng.hitEnemy(e, Math.round(dmg * bonus), "reportbeam", 45);
            }
          }
        }
      }
    }
  }

  // 17. 深科大404假文凭 / 学信网查无此校·裁决印（极简高伤单点核爆，专杀高血机制怪与 Boss！）
  if (eng.weapons.diploma) {
    const w = eng.weapons.diploma;
    w.cd -= dt;
    if (w.cd <= 0 && eng.enemies.length > 0) {
      w.cd = (w.evolved ? 1.05 * getOverCd(w) : WEAPONS.diploma.baseCd * Math.pow(0.92, w.lv - 1)) * st.cdMult;
      const desired = w.evolved ? 2 + Math.floor(st.bonusProj * 0.6) : 1 + Math.floor(st.bonusProj * 0.5);
      const baseDmg = Math.round((w.evolved ? 245 * getOverMult(w) : WEAPONS.diploma.baseDmg * (1 + (w.lv - 1) * 0.34)) * st.dmgMult);
      const { count, dmg } = capCountWithDmg(desired, 2, baseDmg);
      const cands = eng.findHighPriorityEnemies(p.x, p.y, 580, count);
      if (cands.length > 0) {
        sound.playBackstab();
        for (let i = 0; i < cands.length; i++) {
          const tgt = cands[i];
          const antiTough = (w.lv >= 7 || w.evolved) && (tgt.isBoss || tgt.mechanic || tgt.namedElite) ? 1.35 : 1;
          eng.hitEnemy(tgt, Math.round(dmg * antiTough), "diploma", 40, true, w.lv >= 3 || w.evolved);
          if (w.lv >= 4 || w.evolved) {
            eng.damageInCircle(tgt.x, tgt.y - 12, w.evolved ? 64 : 46, Math.round(dmg * 0.55), "diploma", 30, 0);
          }
          if (eng.diplomaStrikes.length < 6) {
            eng.diplomaStrikes.push({ x: tgt.x, y: tgt.y - tgt.drawH * 0.45, evolved: w.evolved, life: 0.26, maxLife: 0.26 });
          }
        }
      }
    }
  }

  // 18. 水手服变声器环刃 / 夹子音极细星环刃（身周极细转圈圈！清爽高攻速护身！）
  if (eng.weapons.voicechanger) {
    const w = eng.weapons.voicechanger;
    w.angle = (w.angle || 0) + (w.evolved ? 6.2 : 4.2 + w.lv * 0.22) * dt;
    w.cd -= dt;
    const hitRad = Math.min(108, (w.evolved ? 94 : 74 + Math.min(4, w.lv) * 4) * Math.min(1.18, st.areaMult));
    eng.voiceRing = {
      active: true,
      angle: w.angle,
      r: w.evolved ? 74 : 62, // 固定清爽细环尺寸，绝不膨胀挡眼！
      evolved: w.evolved,
      lv: w.lv,
    };
    if (w.cd <= 0) {
      w.cd = (w.evolved ? 0.24 * getOverCd(w) : WEAPONS.voicechanger.baseCd * Math.pow(0.93, w.lv - 1)) * st.cdMult;
      const dmg = Math.round((w.evolved ? 48 * getOverMult(w) : WEAPONS.voicechanger.baseDmg * (1 + (w.lv - 1) * 0.27)) * st.dmgMult * (1 + st.bonusProj * 0.18));
      eng.damageInCircle(p.x, p.y - 18, hitRad, dmg, "voicechanger", w.lv >= 3 || w.evolved ? 95 : 40, 0, (e) => {
        if (!e.isBoss && (w.lv >= 4 || w.evolved)) {
          e.slowTimer = Math.max(e.slowTimer, 0.5 * st.ccMult);
        }
      });
    }
  } else {
    eng.voiceRing = null;
  }
}

// ==================== 极细清爽地面环层（永不膨胀、绝不糊屏晃眼！） ====================
export function renderGroundWeaponEffects(ctx, eng) {
  const vis = eng.vfxOpacity ?? 0.46;
  const p = eng.player;

  // 0. 水手服变声器极细旋转细环（周围是很细的在转圈圈！）
  if (eng.voiceRing && eng.voiceRing.active) {
    const vr = eng.voiceRing;
    ctx.save();
    ctx.translate(p.x, p.y - 18);
    ctx.globalAlpha = clamp(vis + 0.15, 0.28, 0.72);
    ctx.strokeStyle = vr.evolved ? "#72f0ff" : "#ff99d6";
    ctx.lineWidth = 1.4;
    ctx.setLineDash([12, 8]);
    ctx.rotate(vr.angle);
    ctx.beginPath();
    ctx.arc(0, 0, vr.r, 0, Math.PI * 2);
    ctx.stroke();

    // 极细反向内环（Lv.3+ 或超武）
    if (vr.lv >= 3 || vr.evolved) {
      ctx.rotate(-vr.angle * 2.1);
      ctx.strokeStyle = vr.evolved ? "#ffe066" : "#80d8ff";
      ctx.lineWidth = 1.1;
      ctx.setLineDash([6, 10]);
      ctx.beginPath();
      ctx.arc(0, 0, vr.r * 0.78, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    // 3 颗极精致的小星点沿细环旋转
    const dots = vr.evolved ? 4 : 3;
    ctx.fillStyle = vr.evolved ? "#fff2a8" : "#ffc2eb";
    for (let i = 0; i < dots; i++) {
      const a = vr.angle * 1.4 + (i / dots) * Math.PI * 2;
      ctx.fillRect(Math.cos(a) * vr.r - 2, Math.sin(a) * vr.r - 2, 4, 4);
    }
    ctx.restore();
  }

  // 1. QQ 群禁言极细外环（纯矢量细环，0 贴图缩放开销！）
  for (let i = 0; i < eng.domainWaves.length; i++) {
    const dw = eng.domainWaves[i];
    const prog = 1 - dw.life / dw.maxLife;
    const curR = dw.r * (0.45 + 0.55 * prog);
    ctx.save();
    ctx.globalAlpha = clamp((1 - prog) * vis * 0.75, 0, 0.5);
    ctx.strokeStyle = dw.evolved ? "#ffe066" : "#b87aff";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.arc(dw.x, dw.y, curR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 2. 空头大饼极细虚线环（紧凑小环，绝不挡地砖与敌弹）
  for (let i = 0; i < eng.zones.length; i++) {
    const z = eng.zones[i];
    const a = Math.min(1, z.life / 0.55);
    ctx.save();
    ctx.globalAlpha = a * vis * 0.62;
    ctx.translate(z.x, z.y);
    ctx.rotate((z.rot || 0) + eng.time * (z.evolved ? 1.1 : 0.6));
    ctx.strokeStyle = z.evolved ? "#ffcf5c" : "#ff9447";
    ctx.lineWidth = 1.4;
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    ctx.arc(0, 0, z.visR || 64, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 3. 白嫖场照闪光雷紧凑细环（小而不晃眼）
  for (let i = 0; i < eng.flashRings.length; i++) {
    const fr = eng.flashRings[i];
    const prog = 1 - fr.life / fr.maxLife;
    ctx.save();
    ctx.globalAlpha = clamp((1 - prog) * vis * 0.85, 0, 0.55);
    ctx.strokeStyle = fr.evolved ? "#fff2a8" : "#9ce6ff";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(fr.x, fr.y, fr.r * (0.55 + 0.45 * prog), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

// ==================== 紧凑极细前景技能层（全特效缩小，绝不晃眼、绝不挡怪！） ====================
export function renderWeaponEffects(ctx, eng) {
  const vis = eng.vfxOpacity ?? 0.46;
  const p = eng.player;

  // 1. 飞旋假良心报：极细轨道环 + 迷你精致飞镖
  if (eng.orbits.length > 0) {
    const paperIcon = assets.get("vfx_paper_clean") || assets.get("w_paper");
    ctx.save();
    ctx.globalAlpha = clamp(vis * 0.55, 0.18, 0.42);
    ctx.strokeStyle = eng.orbits[0].evolved ? "#ffe066" : "#d8d0bc";
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(p.x, p.y - 18, eng.orbits[0].ringR || 78, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    for (let i = 0; i < eng.orbits.length; i++) {
      const ob = eng.orbits[i];
      ctx.save();
      ctx.globalAlpha = clamp(vis + 0.2, 0.35, 0.78);
      ctx.translate(ob.x, ob.y);
      ctx.rotate(ob.angle * 3.2);
      if (paperIcon) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(paperIcon, -9, -9, 18, 18);
      } else {
        ctx.strokeStyle = ob.evolved ? "#ffe066" : "#f5ecd7";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(-7, -4, 14, 8);
      }
      ctx.restore();
    }
  }

  // 2. 一键拉黑纤细护盾：极细护体弧 + 迷你红金挡片
  if (eng.blockWalls.length > 0) {
    const blockIcon = assets.get("vfx_block_clean");
    ctx.save();
    ctx.globalAlpha = clamp(vis * 0.45, 0.16, 0.36);
    ctx.strokeStyle = eng.blockWalls[0].evolved ? "#ffe066" : "#ff5268";
    ctx.lineWidth = 1.1;
    ctx.setLineDash([5, 7]);
    ctx.beginPath();
    ctx.arc(p.x, p.y - 18, eng.blockWalls[0].ringR || 74, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    for (let i = 0; i < eng.blockWalls.length; i++) {
      const bw = eng.blockWalls[i];
      ctx.save();
      ctx.globalAlpha = clamp(vis + 0.22, 0.38, 0.8);
      ctx.translate(bw.x, bw.y);
      if (blockIcon) {
        ctx.rotate(blockIcon.height > blockIcon.width ? bw.ang : bw.ang + Math.PI / 2);
        ctx.imageSmoothingEnabled = false;
        const longSide = 18;
        const sc = longSide / Math.max(blockIcon.width, blockIcon.height);
        const w = blockIcon.width * sc;
        const h = blockIcon.height * sc;
        ctx.drawImage(blockIcon, -w / 2, -h / 2, w, h);
      } else {
        ctx.rotate(bw.ang + Math.PI / 2);
        ctx.strokeStyle = bw.evolved ? "#ffe066" : "#ff4d64";
        ctx.lineWidth = 2;
        ctx.strokeRect(-8, -3, 16, 6);
      }
      ctx.restore();
    }
  }

  // 3. 幻影龙小弟冲锋军团（小巧轻透）
  if (eng.summons.length > 0) {
    const xdImg = assets.get("npc_xiaodi");
    for (let i = 0; i < eng.summons.length; i++) {
      const sm = eng.summons[i];
      ctx.save();
      ctx.translate(sm.x, sm.y);
      ctx.globalAlpha = clamp(vis + 0.15, 0.32, 0.72);
      if (xdImg) {
        ctx.imageSmoothingEnabled = false;
        if (sm.vx < 0) ctx.scale(-1, 1);
        const h = 28;
        const w = (xdImg.width / xdImg.height) * h;
        ctx.drawImage(xdImg, -w / 2, -h + 4, w, h);
      }
      ctx.restore();
    }
  }

  // 4. 抛物线白嫖礼盒炸弹（迷你 16px）
  if (eng.thrownBombs.length > 0) {
    const giftIcon = assets.get("w_giftbox");
    for (let i = 0; i < eng.thrownBombs.length; i++) {
      const tb = eng.thrownBombs[i];
      const prog = clamp(tb.t / tb.dur, 0, 1);
      const x = tb.sx + (tb.tx - tb.sx) * prog;
      const y = tb.sy + (tb.ty - tb.sy) * prog - Math.sin(prog * Math.PI) * 52;
      ctx.save();
      ctx.globalAlpha = clamp(vis + 0.25, 0.42, 0.85);
      ctx.translate(x, y);
      ctx.rotate(prog * 7);
      if (giftIcon) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(giftIcon, -8, -8, 16, 16);
      } else {
        ctx.fillStyle = tb.evolved ? "#ffe066" : "#ff4d64";
        ctx.fillRect(-6, -6, 12, 12);
      }
      ctx.restore();
    }
  }

  // 5. 紧凑极细刀光弧（固定小半径 <= 72px，绝不膨胀闪屏！）
  for (let i = 0; i < eng.slashes.length; i++) {
    const s = eng.slashes[i];
    const a = clamp(s.life / s.maxLife, 0, 1);
    ctx.save();
    ctx.globalAlpha = a * vis * 0.82;
    ctx.strokeStyle = s.evolved ? "#ffcf5c" : "#ff4860";
    ctx.lineWidth = s.evolved ? 2.4 : 2.0;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(s.x, s.y, Math.min(72, s.r * 0.56), s.a0, s.a1);
    ctx.stroke();
    ctx.restore();
  }

  // 6. 反手举报极细激光线（1.6px 利落细束）
  for (let i = 0; i < eng.laserBeams.length; i++) {
    const lb = eng.laserBeams[i];
    const a = clamp(lb.life / lb.maxLife, 0, 1);
    ctx.save();
    ctx.globalAlpha = a * clamp(vis + 0.15, 0.35, 0.72);
    ctx.strokeStyle = lb.evolved ? "#ffcf5c" : "#ff4c6e";
    ctx.lineWidth = lb.evolved ? 2.2 : 1.5;
    ctx.beginPath();
    ctx.moveTo(lb.x1, lb.y1);
    ctx.lineTo(lb.x2, lb.y2);
    ctx.stroke();
    ctx.restore();
  }

  // 7. 玩家弹幕（全部迷你紧凑化，不刺眼！）
  for (let i = 0; i < eng.projectiles.length; i++) {
    const pr = eng.projectiles[i];
    ctx.save();
    ctx.globalAlpha = clamp(vis + 0.16, 0.32, 0.74);
    ctx.translate(pr.x, pr.y);
    ctx.rotate(pr.boomerang || pr.spiral ? eng.time * 14 : Math.atan2(pr.vy, pr.vx));
    if (pr.kind === "phone" || pr.kind === "phone_evo") {
      ctx.fillStyle = pr.kind === "phone_evo" ? "#66e3ff" : "#495d8f";
      ctx.fillRect(-6, -2.5, 12, 5);
    } else if (pr.kind === "essay" || pr.kind === "essay_evo") {
      ctx.strokeStyle = pr.kind === "essay_evo" ? "#ffe066" : "#80c4ff";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(-5, 0, pr.visR || 14, -0.85, 0.85);
      ctx.stroke();
    } else if (pr.kind === "coswig" || pr.kind === "coswig_evo") {
      ctx.strokeStyle = pr.kind === "coswig_evo" ? "#ff9ef5" : "#a892ff";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-9, -2);
      ctx.quadraticCurveTo(0, 4, 9, -2);
      ctx.stroke();
    } else if (pr.kind === "ticket" || pr.kind === "ticket_evo") {
      ctx.strokeStyle = pr.kind === "ticket_evo" ? "#72f5e8" : "#ff85a1";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-7, -3.5, 14, 7);
    } else {
      ctx.strokeStyle = pr.kind === "check_evo" ? "#ff7a5c" : "#ffe082";
      ctx.lineWidth = 1.6;
      ctx.strokeRect(-7, -4, 14, 8);
    }
    ctx.restore();
  }

  // 8. 背刺暗杀紧凑交叉细闪
  for (let i = 0; i < eng.backstabFlashes.length; i++) {
    const bs = eng.backstabFlashes[i];
    const a = clamp(bs.life / bs.maxLife, 0, 1);
    ctx.save();
    ctx.globalAlpha = a * clamp(vis + 0.15, 0.35, 0.72);
    ctx.translate(bs.x, bs.y);
    ctx.strokeStyle = bs.evolved ? "#c878ff" : "#62f5a8";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-11, -11); ctx.lineTo(11, 11);
    ctx.moveTo(11, -11); ctx.lineTo(-11, 11);
    ctx.stroke();
    ctx.restore();
  }

  // 9. 深科大404假文凭精简红叉裁决印（零晃眼！）
  for (let i = 0; i < eng.diplomaStrikes.length; i++) {
    const ds = eng.diplomaStrikes[i];
    const a = clamp(ds.life / ds.maxLife, 0, 1);
    ctx.save();
    ctx.globalAlpha = a * clamp(vis + 0.25, 0.45, 0.85);
    ctx.translate(ds.x, ds.y);
    ctx.strokeStyle = ds.evolved ? "#ffe066" : "#ff4c68";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, 16 * (1.2 - a * 0.25), 0, Math.PI * 2);
    ctx.moveTo(-10, -10); ctx.lineTo(10, 10);
    ctx.moveTo(10, -10); ctx.lineTo(-10, 10);
    ctx.stroke();
    ctx.restore();
  }

  // 10. 极细毒誓天雷（纤细清晰，不再满屏白闪）
  for (let i = 0; i < eng.lightnings.length; i++) {
    const l = eng.lightnings[i];
    const a = clamp(l.life / l.maxLife, 0, 1);
    ctx.save();
    ctx.globalAlpha = a * vis * 0.85;
    ctx.strokeStyle = l.evolved ? "#ffe066" : "#c878ff";
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(l.x, l.y - 220);
    ctx.lineTo(l.x - 6, l.y - 110);
    ctx.lineTo(l.x + 6, l.y - 50);
    ctx.lineTo(l.x, l.y);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(l.x, l.y, l.r, 0, Math.PI * 2);
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
  }
}
