// 16 大主动武器 + 16 大超武全自动发射（支持 Lv.8 与超武无限突破 + 清爽防遮挡透视像素特效！）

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

function getOverMult(w) {
  return 1 + (w.overLv || 0) * 0.2;
}

function getOverCd(w) {
  return Math.pow(0.94, w.overLv || 0);
}

export function updateAllWeapons(eng, dt) {
  const p = eng.player;
  const st = eng.getStats();

  // 1. 双面黑心斩 / 血债断情灭世斩
  if (eng.weapons.blade) {
    const w = eng.weapons.blade;
    w.cd -= dt;
    if (w.cd <= 0) {
      const def = WEAPONS.blade;
      w.cd = (w.evolved ? 0.65 * getOverCd(w) : def.baseCd * Math.pow(0.92, w.lv - 1)) * st.cdMult;
      const dmg = Math.round((w.evolved ? 74 * getOverMult(w) : def.baseDmg * (1 + (w.lv - 1) * 0.25)) * st.dmgMult);
      const rad = (w.evolved ? 176 : def.baseArea * (1 + (w.lv - 1) * 0.08)) * st.areaMult;
      sound.playSlash();
      if (w.evolved) {
        eng.spawnSlash(p.x, p.y - 20, 0, Math.PI * 2, rad, dmg, "blade", true);
      } else {
        const baseAng = p.facing > 0 ? 0 : Math.PI;
        eng.spawnSlash(p.x + p.facing * 26, p.y - 20, baseAng - 1.15, baseAng + 1.15, rad, dmg, "blade", false);
        if (w.lv >= 2 || st.bonusProj >= 1) {
          const backAng = p.facing > 0 ? Math.PI : 0;
          eng.spawnSlash(p.x - p.facing * 26, p.y - 20, backAng - 1.15, backAng + 1.15, rad * 0.92, dmg, "blade", false);
        }
        if (w.lv >= 4) {
          eng.spawnSlash(p.x, p.y - 48, -Math.PI * 0.85, -Math.PI * 0.15, rad * 0.88, dmg, "blade", false);
          eng.spawnSlash(p.x, p.y + 8, Math.PI * 0.15, Math.PI * 0.85, rad * 0.88, dmg, "blade", false);
        }
      }
    }
  }

  // 2. 飞旋假良心报 / 全网洗白头条风暴
  if (eng.weapons.paper) {
    const w = eng.weapons.paper;
    const orbCount = w.evolved ? Math.min(10, 8 + Math.floor((w.overLv || 0) / 2)) : Math.min(7, 1 + w.lv + st.bonusProj);
    const radius = (w.evolved ? 118 : 68 + Math.min(5, w.lv) * 8) * st.areaMult;
    const speed = w.evolved ? 5.8 : 3.0 + w.lv * 0.32;
    const dmg = Math.round((w.evolved ? 48 * getOverMult(w) : WEAPONS.paper.baseDmg * (1 + (w.lv - 1) * 0.25)) * st.dmgMult);

    if (w.evolved) {
      w.activeTimer = 99;
    } else if ((w.activeTimer || 0) > 0) {
      w.activeTimer -= dt;
    } else {
      w.cd -= dt;
      if (w.cd <= 0) {
        w.activeTimer = WEAPONS.paper.baseDur + w.lv * 0.3;
        w.cd = Math.max(0.85, WEAPONS.paper.baseCd * st.cdMult - 0.22 * w.lv);
      }
    }

    if ((w.activeTimer || 0) > 0) {
      w.angle = (w.angle || 0) + speed * dt;
      eng.orbits = [];
      for (let i = 0; i < orbCount; i++) {
        const a = w.angle + (i / orbCount) * Math.PI * 2;
        const ox = p.x + Math.cos(a) * radius;
        const oy = p.y - 20 + Math.sin(a) * radius;
        eng.orbits.push({ x: ox, y: oy, r: w.evolved ? 20 : 15, evolved: w.evolved, angle: a });
        eng.damageInCircle(ox, oy, w.evolved ? 34 : 25, dmg, "paper", 155, 0.22);
        if (w.evolved || w.lv >= 4) {
          for (const ep of eng.enemyProjs) {
            if (!ep.eliteBullet && distSq(ox, oy, ep.x, ep.y) < 30 * 30) ep.life = 0;
          }
        }
      }
    } else {
      eng.orbits = [];
    }
  } else {
    eng.orbits = [];
  }

  // 3. 造谣截图飞弹 / 百万水军连珠激光炮
  if (eng.weapons.phone) {
    const w = eng.weapons.phone;
    w.cd -= dt;
    if (w.cd <= 0 && eng.enemies.length > 0) {
      w.cd = (w.evolved ? 0.2 * getOverCd(w) : WEAPONS.phone.baseCd * Math.pow(0.91, w.lv - 1)) * st.cdMult;
      const shots = w.evolved ? 2 + Math.floor(st.bonusProj * 0.7) : Math.min(7, 1 + Math.floor(w.lv / 2) + st.bonusProj);
      const dmg = Math.round((w.evolved ? 44 * getOverMult(w) : WEAPONS.phone.baseDmg * (1 + (w.lv - 1) * 0.23)) * st.dmgMult);
      const pierce = w.evolved ? 5 : w.lv >= 6 ? 3 : w.lv >= 3 ? 2 : 1;
      const targets = eng.findNearestEnemies(p.x, p.y, shots, w.lv >= 7 || w.evolved);
      for (let i = 0; i < shots; i++) {
        const tgt = targets[i % Math.max(1, targets.length)];
        const ang = tgt ? Math.atan2(tgt.y - p.y, tgt.x - p.x) + (i - (shots - 1) / 2) * 0.08 : (p.facing > 0 ? 0 : Math.PI);
        const spd = (w.evolved ? 700 : 520) * st.projSpdMult;
        eng.projectiles.push({
          weaponId: "phone",
          kind: w.evolved ? "phone_evo" : "phone",
          x: p.x,
          y: p.y - 22,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          r: w.evolved ? 13 : 10,
          dmg,
          pierce,
          hitSet: new Set(),
          life: 1.8,
        });
      }
    }
  }

  // 4. 空头大饼毒阵 / 庞氏骗局炼狱熔岩
  if (eng.weapons.pie) {
    const w = eng.weapons.pie;
    w.cd -= dt;
    if (w.cd <= 0) {
      w.cd = (w.evolved ? 2.0 * getOverCd(w) : WEAPONS.pie.baseCd * Math.pow(0.92, w.lv - 1)) * st.cdMult;
      const count = w.evolved ? 3 + Math.min(2, st.bonusProj) : 1 + Math.floor(w.lv / 2) + Math.min(2, st.bonusProj);
      const rad = (w.evolved ? 118 : 66 + Math.min(6, w.lv) * 8) * st.areaMult;
      const dmg = Math.round((w.evolved ? 38 * getOverMult(w) : WEAPONS.pie.baseDmg * (1 + (w.lv - 1) * 0.26)) * st.dmgMult);
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const d = 88 + Math.random() * 190;
        eng.zones.push({
          weaponId: "pie",
          x: p.x + Math.cos(a) * d,
          y: p.y + Math.sin(a) * d,
          r: rad,
          dmg,
          tick: 0,
          rot: Math.random() * 6,
          life: w.evolved ? 4.8 : 3.1 + w.lv * 0.25,
          maxLife: w.evolved ? 4.8 : 3.1 + w.lv * 0.25,
          evolved: w.evolved,
        });
      }
    }
  }

  // 5. 回旋空头支票 / 无限连环欠条锯盘
  if (eng.weapons.check) {
    const w = eng.weapons.check;
    w.cd -= dt;
    if (w.cd <= 0) {
      w.cd = (w.evolved ? 0.96 * getOverCd(w) : WEAPONS.check.baseCd * Math.pow(0.93, w.lv - 1)) * st.cdMult;
      const count = w.evolved ? 3 + st.bonusProj : 1 + Math.floor(w.lv / 2) + st.bonusProj;
      const dmg = Math.round((w.evolved ? 76 * getOverMult(w) : WEAPONS.check.baseDmg * (1 + (w.lv - 1) * 0.24)) * st.dmgMult);
      const nearest = eng.findNearestEnemies(p.x, p.y, count);
      for (let i = 0; i < count; i++) {
        const tgt = nearest[i % Math.max(1, nearest.length)];
        const ang = tgt ? Math.atan2(tgt.y - p.y, tgt.x - p.x) : Math.random() * Math.PI * 2;
        const spd = 460 * st.projSpdMult;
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
          r: (w.evolved ? 23 : 15 + Math.min(5, w.lv)) * st.areaMult,
          dmg,
          pierce: 999,
          hitCooldowns: new Map(),
          life: 2.3,
        });
      }
    }
  }

  // 6. 毒誓反噬天雷 / 满门发誓天劫连雷
  if (eng.weapons.vow) {
    const w = eng.weapons.vow;
    w.cd -= dt;
    if (w.cd <= 0 && eng.enemies.length > 0) {
      w.cd = (w.evolved ? 1.15 * getOverCd(w) : WEAPONS.vow.baseCd * Math.pow(0.91, w.lv - 1)) * st.cdMult;
      const strikes = w.evolved ? 6 + st.bonusProj : Math.min(8, 1 + w.lv + st.bonusProj);
      const rad = (w.evolved ? 96 : 60 + Math.min(6, w.lv) * 5) * st.areaMult;
      const dmg = Math.round((w.evolved ? 130 * getOverMult(w) : WEAPONS.vow.baseDmg * (1 + (w.lv - 1) * 0.27)) * st.dmgMult);
      const visible = eng.enemies.filter(
        (e) => !e.dead && Math.abs(e.x - p.x) < eng.viewW * 0.55 && Math.abs(e.y - p.y) < eng.viewH * 0.55
      );
      if (visible.length > 0) {
        sound.playThunder();
        eng.shake = Math.max(eng.shake, w.evolved ? 5 : 3);
        for (let i = 0; i < strikes; i++) {
          const alive = visible.filter((e) => !e.dead);
          if (alive.length === 0) break;
          const elites = alive.filter((e) => e.isBoss || e.namedElite || e.isElite);
          const pool = (w.lv >= 6 || w.evolved) && elites.length > 0 && Math.random() < 0.55 ? elites : alive;
          const tgt = pool[Math.floor(Math.random() * pool.length)];
          eng.lightnings.push({ x: tgt.x, y: tgt.y, r: rad, life: 0.3, maxLife: 0.3, evolved: w.evolved });
          eng.damageInCircle(tgt.x, tgt.y, rad, dmg, "vow", 90, 0);
        }
      }
    }
  }

  // 7. QQ群土皇帝禁言结界 / 一言堂禁言绝域
  if (eng.weapons.qqdomain) {
    const w = eng.weapons.qqdomain;
    w.cd -= dt;
    if (w.cd <= 0) {
      w.cd = (w.evolved ? 0.52 * getOverCd(w) : WEAPONS.qqdomain.baseCd * Math.pow(0.92, w.lv - 1)) * st.cdMult;
      const rad = (w.evolved ? 185 : 108 + Math.min(6, w.lv) * 14) * st.areaMult;
      const dmg = Math.round((w.evolved ? 42 * getOverMult(w) : WEAPONS.qqdomain.baseDmg * (1 + (w.lv - 1) * 0.26)) * st.dmgMult);
      eng.domainWaves.push({ x: p.x, y: p.y - 16, r: rad, evolved: w.evolved, life: 0.42, maxLife: 0.42 });

      const r2 = rad * rad;
      for (const e of eng.enemies) {
        if (e.dead) continue;
        if (distSq(p.x, p.y - 16, e.x, e.y - 12) <= r2) {
          eng.hitEnemy(e, dmg, "qqdomain", w.lv >= 4 || w.evolved ? 135 : 40);
          if (!e.isBoss) {
            e.slowTimer = Math.max(e.slowTimer, (w.evolved ? 1.25 : 0.72) * st.ccMult);
            if ((w.lv >= 3 || w.evolved) && !e.namedElite) {
              e.stunTimer = Math.max(e.stunTimer, (w.evolved ? 0.55 : 0.36) * st.ccMult);
            }
          }
        }
      }
      eng.hitPropsInCircle(p.x, p.y, rad, dmg);
    }
  }

  // 8. 一键拉黑红叹号墙 / 绝对孤岛拉黑矩阵
  if (eng.weapons.blockwall) {
    const w = eng.weapons.blockwall;
    const count = w.evolved ? 6 : Math.min(5, 1 + Math.ceil(w.lv * 0.6) + Math.min(2, st.bonusProj));
    const radius = (w.evolved ? 94 : 74) * st.areaMult;
    const dmg = Math.round((w.evolved ? 52 * getOverMult(w) : WEAPONS.blockwall.baseDmg * (1 + (w.lv - 1) * 0.25)) * st.dmgMult);

    w.angle = (w.angle || 0) + (w.evolved ? 2.5 : 1.8) * dt;
    if (w.evolved) w.activeTimer = 99;
    else if ((w.activeTimer || 0) > 0) w.activeTimer -= dt;
    else {
      w.cd -= dt;
      if (w.cd <= 0) {
        w.activeTimer = 3.2 + w.lv * 0.3;
        w.cd = Math.max(0.9, WEAPONS.blockwall.baseCd * st.cdMult - w.lv * 0.22);
      }
    }

    if ((w.activeTimer || 0) > 0) {
      eng.blockWalls = [];
      for (let i = 0; i < count; i++) {
        const a = w.angle + (i / count) * Math.PI * 2;
        const bx = p.x + Math.cos(a) * radius;
        const by = p.y - 18 + Math.sin(a) * radius;
        eng.blockWalls.push({ x: bx, y: by, ang: a, evolved: w.evolved, r: w.evolved ? 22 : 17 });
        for (const ep of eng.enemyProjs) {
          if (distSq(bx, by, ep.x, ep.y) < 34 * 34) {
            ep.life = 0;
            sound.playBlock();
          }
        }
        eng.damageInCircle(bx, by, w.evolved ? 34 : 26, dmg, "blockwall", w.evolved ? 260 : 200, 0.28);
      }
    } else {
      eng.blockWalls = [];
    }
  } else {
    eng.blockWalls = [];
  }

  // 9. 白嫖礼物回旋匣 / 忘恩负义爆破魔匣
  if (eng.weapons.giftbox) {
    const w = eng.weapons.giftbox;
    w.cd -= dt;
    if (w.cd <= 0) {
      w.cd = (w.evolved ? 1.4 * getOverCd(w) : WEAPONS.giftbox.baseCd * Math.pow(0.92, w.lv - 1)) * st.cdMult;
      const count = w.evolved ? 3 + Math.min(2, st.bonusProj) : 1 + Math.floor(w.lv / 2) + Math.min(2, st.bonusProj);
      const dmg = Math.round((w.evolved ? 92 * getOverMult(w) : WEAPONS.giftbox.baseDmg * (1 + (w.lv - 1) * 0.26)) * st.dmgMult);
      const targets = eng.findNearestEnemies(p.x, p.y, count);
      for (let i = 0; i < count; i++) {
        const tgt = targets[i % Math.max(1, targets.length)];
        const tx = tgt ? tgt.x : p.x + (Math.random() - 0.5) * 260;
        const ty = tgt ? tgt.y : p.y + (Math.random() - 0.5) * 220;
        eng.thrownBombs.push({
          sx: p.x, sy: p.y - 24,
          tx, ty,
          t: 0, dur: 0.52,
          r: (w.evolved ? 102 : 70 + Math.min(6, w.lv) * 5) * st.areaMult,
          dmg,
          splitCount: w.evolved ? 4 : w.lv >= 3 ? 2 : 0,
          evolved: w.evolved,
        });
      }
    }
  }

  // 10. 『杀死了过去的自己』小作文风暴 / 反向造谣洗白大字报
  if (eng.weapons.essay) {
    const w = eng.weapons.essay;
    w.cd -= dt;
    if (w.cd <= 0) {
      w.cd = (w.evolved ? 1.45 * getOverCd(w) : WEAPONS.essay.baseCd * Math.pow(0.92, w.lv - 1)) * st.cdMult;
      const waves = w.evolved ? 4 : w.lv >= 4 ? 3 : w.lv >= 2 ? 2 : 1;
      const dmg = Math.round((w.evolved ? 60 * getOverMult(w) : WEAPONS.essay.baseDmg * (1 + (w.lv - 1) * 0.25)) * st.dmgMult);
      if (w.evolved || w.lv >= 3) {
        p.shield = Math.min(55, Math.max(p.shield || 0, w.evolved ? 30 : 14 + w.lv));
      }
      const baseAng = p.facing > 0 ? 0 : Math.PI;
      for (let i = 0; i < waves; i++) {
        const ang = w.evolved
          ? (i / waves) * Math.PI * 2 + (w.spin || 0)
          : baseAng + (i === 1 ? Math.PI : i === 2 ? Math.PI * 0.5 : 0);
        const spd = (w.evolved ? 390 : 330) * st.projSpdMult;
        eng.projectiles.push({
          weaponId: "essay",
          kind: w.evolved ? "essay_evo" : "essay",
          x: p.x,
          y: p.y - 20,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          r: (w.evolved ? 32 : 22 + Math.min(5, w.lv) * 2) * st.areaMult,
          dmg,
          pierce: 99,
          hitSet: new Set(),
          life: 1.45,
        });
      }
      w.spin = (w.spin || 0) + 0.55;
    }
  }

  // 11. 背后背刺热心同事刃 / 无声背刺影杀连斩
  if (eng.weapons.backstab) {
    const w = eng.weapons.backstab;
    w.cd -= dt;
    if (w.cd <= 0 && eng.enemies.length > 0) {
      w.cd = (w.evolved ? 0.88 * getOverCd(w) : WEAPONS.backstab.baseCd * Math.pow(0.91, w.lv - 1)) * st.cdMult;
      const hits = w.evolved ? 7 + st.bonusProj : Math.min(5, 1 + Math.floor(w.lv / 2) + Math.min(2, st.bonusProj));
      const dmg = Math.round((w.evolved ? 126 * getOverMult(w) : WEAPONS.backstab.baseDmg * (1 + (w.lv - 1) * 0.27)) * st.dmgMult);
      const cands = eng.enemies
        .filter((e) => !e.dead && distSq(p.x, p.y, e.x, e.y) < 580 * 580)
        .sort((a, b) => (b.isBoss ? 99999 : b.namedElite ? 50000 : b.isElite ? 9999 : b.hp) - (a.isBoss ? 99999 : a.namedElite ? 50000 : a.isElite ? 9999 : a.hp));

      if (cands.length > 0) {
        sound.playBackstab();
        for (let i = 0; i < Math.min(hits, cands.length); i++) {
          const tgt = cands[i];
          const wasAlive = !tgt.dead;
          eng.hitEnemy(tgt, dmg, "backstab", 35, true);
          eng.backstabFlashes.push({
            x: tgt.x,
            y: tgt.y - tgt.drawH * 0.45,
            evolved: w.evolved,
            life: 0.25,
            maxLife: 0.25,
          });
          if (wasAlive && tgt.dead && (w.lv >= 4 || w.evolved)) {
            p.hp = Math.min(p.maxHp, p.hp + (w.evolved ? 3 : 1.5));
          }
        }
      }
    }
  }

  // 12. 新圈子拉人喇叭 / 龙小弟狂热冲锋军团
  if (eng.weapons.megaphone) {
    const w = eng.weapons.megaphone;
    w.cd -= dt;
    if (w.cd <= 0) {
      w.cd = (w.evolved ? 1.5 * getOverCd(w) : WEAPONS.megaphone.baseCd * Math.pow(0.92, w.lv - 1)) * st.cdMult;
      const count = w.evolved ? 6 + st.bonusProj : Math.min(5, 1 + Math.floor((w.lv + 1) / 2) + Math.min(2, st.bonusProj));
      const dmg = Math.round((w.evolved ? 88 * getOverMult(w) : WEAPONS.megaphone.baseDmg * (1 + (w.lv - 1) * 0.26)) * st.dmgMult * st.minionDmgMult);
      const rad = (w.evolved ? 84 : 54 + Math.min(6, w.lv) * 5) * st.areaMult;
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + Math.random() * 0.5;
        eng.summons.push({
          x: p.x + Math.cos(ang) * 28,
          y: p.y + Math.sin(ang) * 28,
          vx: Math.cos(ang) * 265,
          vy: Math.sin(ang) * 265,
          dmg,
          rad,
          evolved: w.evolved,
          trailCd: 0.15,
          life: 2.5,
        });
      }
    }
  }

  // 13. 蹭展山寨Cos假发刃 / 照骗百万P图幻影阵（追踪弹射连跳！）
  if (eng.weapons.coswig) {
    const w = eng.weapons.coswig;
    w.cd -= dt;
    if (w.cd <= 0 && eng.enemies.length > 0) {
      w.cd = (w.evolved ? 0.85 * getOverCd(w) : WEAPONS.coswig.baseCd * Math.pow(0.92, w.lv - 1)) * st.cdMult;
      const count = w.evolved ? 6 + Math.min(2, st.bonusProj) : Math.min(5, 1 + Math.ceil(w.lv * 0.55) + Math.min(2, st.bonusProj));
      const bounces = w.evolved ? 9 : 2 + Math.floor(w.lv * 0.7);
      const dmg = Math.round((w.evolved ? 52 * getOverMult(w) : WEAPONS.coswig.baseDmg * (1 + (w.lv - 1) * 0.24)) * st.dmgMult);
      const targets = eng.findNearestEnemies(p.x, p.y, count);
      for (let i = 0; i < count; i++) {
        const tgt = targets[i % Math.max(1, targets.length)];
        const ang = tgt ? Math.atan2(tgt.y - p.y, tgt.x - p.x) : Math.random() * Math.PI * 2;
        const spd = (w.evolved ? 620 : 480) * st.projSpdMult;
        eng.projectiles.push({
          weaponId: "coswig",
          kind: w.evolved ? "coswig_evo" : "coswig",
          bouncing: true,
          bouncesLeft: bounces,
          rampDmg: w.lv >= 7 || w.evolved,
          speed: spd,
          x: p.x,
          y: p.y - 20,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          r: w.evolved ? 13 : 10,
          dmg,
          pierce: bounces + 1,
          hitSet: new Set(),
          life: 2.6,
        });
      }
    }
  }

  // 14. 白嫖场照闪光雷 / 全场盲拍爆闪矩阵（致盲定身 + 震碎环内弹幕！）
  if (eng.weapons.flashcam) {
    const w = eng.weapons.flashcam;
    w.cd -= dt;
    if (w.cd <= 0 && eng.enemies.length > 0) {
      w.cd = (w.evolved ? 1.3 * getOverCd(w) : WEAPONS.flashcam.baseCd * Math.pow(0.91, w.lv - 1)) * st.cdMult;
      const bursts = w.evolved ? 5 + Math.min(2, st.bonusProj) : Math.min(4, 1 + Math.floor(w.lv / 2) + Math.min(1, st.bonusProj));
      const rad = (w.evolved ? 112 : 76 + Math.min(6, w.lv) * 6) * st.areaMult;
      const dmg = Math.round((w.evolved ? 78 * getOverMult(w) : WEAPONS.flashcam.baseDmg * (1 + (w.lv - 1) * 0.25)) * st.dmgMult);
      const targets = eng.findNearestEnemies(p.x, p.y, bursts, true);
      if (targets.length > 0) {
        sound.playBlock();
        for (let i = 0; i < Math.min(bursts, targets.length); i++) {
          const tgt = targets[i];
          eng.flashRings.push({ x: tgt.x, y: tgt.y - 12, r: rad, evolved: w.evolved, life: 0.34, maxLife: 0.34 });
          // 震碎闪光环内常规敌方弹幕（Sakura/波兰与Boss的精英弹幕不可秒消，保持走位压迫感！）
          if (w.evolved || w.lv >= 5) {
            for (const ep of eng.enemyProjs) {
              if (!ep.eliteBullet && distSq(tgt.x, tgt.y - 12, ep.x, ep.y) <= rad * rad) ep.life = 0;
            }
          }
          for (const e of eng.enemies) {
            if (e.dead) continue;
            if (distSq(tgt.x, tgt.y - 12, e.x, e.y - 12) <= (rad + e.r) ** 2) {
              eng.hitEnemy(e, dmg, "flashcam", 65);
              if (!e.isBoss) {
                e.slowTimer = Math.max(e.slowTimer, 1.1 * st.ccMult);
                if ((w.lv >= 3 || w.evolved) && !e.namedElite) {
                  e.stunTimer = Math.max(e.stunTimer, (w.evolved ? 0.85 : 0.55) * st.ccMult);
                }
              }
            }
          }
        }
      }
    }
  }

  // 15. 漫展逃票回旋通票 / 无限蹭展彩虹环绕刃（高速交叉八字轨道贯穿！）
  if (eng.weapons.ticket) {
    const w = eng.weapons.ticket;
    w.cd -= dt;
    if (w.cd <= 0) {
      w.cd = (w.evolved ? 1.05 * getOverCd(w) : WEAPONS.ticket.baseCd * Math.pow(0.92, w.lv - 1)) * st.cdMult;
      const count = w.evolved ? 6 + Math.min(2, st.bonusProj) : Math.min(5, 1 + Math.ceil(w.lv * 0.5) + Math.min(2, st.bonusProj));
      const dmg = Math.round((w.evolved ? 64 * getOverMult(w) : WEAPONS.ticket.baseDmg * (1 + (w.lv - 1) * 0.25)) * st.dmgMult);
      const baseSpin = (w.spin || 0);
      w.spin = baseSpin + 0.7;
      for (let i = 0; i < count; i++) {
        const ang = baseSpin + (i / count) * Math.PI * 2;
        const spd = (w.evolved ? 520 : 410) * st.projSpdMult;
        eng.projectiles.push({
          weaponId: "ticket",
          kind: w.evolved ? "ticket_evo" : "ticket",
          spiral: true,
          turnRate: (i % 2 === 0 ? 1 : -1) * (w.evolved ? 2.4 : 1.85),
          x: p.x,
          y: p.y - 20,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          r: (w.evolved ? 16 : 12) * st.areaMult,
          dmg,
          pierce: 999,
          hitCooldowns: new Map(),
          boomerang: true,
          dirX: 0,
          dirY: 0,
          life: 1.9,
        });
      }
    }
  }

  // 16. 反手举报脉冲枪 / 全网反向控评脉冲枪（贯穿全屏细激光，专克群友与漫展弹幕怪！）
  if (eng.weapons.reportbeam) {
    const w = eng.weapons.reportbeam;
    w.cd -= dt;
    if (w.cd <= 0 && eng.enemies.length > 0) {
      w.cd = (w.evolved ? 0.72 * getOverCd(w) : WEAPONS.reportbeam.baseCd * Math.pow(0.91, w.lv - 1)) * st.cdMult;
      const beams = w.evolved ? 5 + Math.min(2, st.bonusProj) : Math.min(4, 1 + Math.floor(w.lv / 2) + Math.min(1, st.bonusProj));
      const dmg = Math.round((w.evolved ? 94 * getOverMult(w) : WEAPONS.reportbeam.baseDmg * (1 + (w.lv - 1) * 0.27)) * st.dmgMult);
      const targets = eng.findNearestEnemies(p.x, p.y, beams, true);
      if (targets.length > 0) {
        sound.playSlash();
        const beamLen = 540 * st.areaMult;
        for (let i = 0; i < beams; i++) {
          const tgt = targets[i % targets.length];
          const ang = Math.atan2(tgt.y - 16 - (p.y - 20), tgt.x - p.x) + (i >= targets.length ? (i - targets.length + 1) * 0.25 : 0);
          const x1 = p.x;
          const y1 = p.y - 20;
          const x2 = x1 + Math.cos(ang) * beamLen;
          const y2 = y1 + Math.sin(ang) * beamLen;
          eng.laserBeams.push({ x1, y1, x2, y2, evolved: w.evolved, life: 0.2, maxLife: 0.2 });

          // 点到线段距离精准伤害整条直线上的所有敌群！
          const dx = x2 - x1;
          const dy = y2 - y1;
          const len2 = dx * dx + dy * dy || 1;
          for (const e of eng.enemies) {
            if (e.dead) continue;
            const t = clamp(((e.x - x1) * dx + (e.y - 16 - y1) * dy) / len2, 0, 1);
            const px = x1 + t * dx;
            const py = y1 + t * dy;
            const hitR = (w.evolved ? 22 : 16) + e.r;
            if (distSq(px, py, e.x, e.y - 16) <= hitR * hitR) {
              const bonus = (w.lv >= 3 || w.evolved) && (e.ranged || e.namedElite) ? 1.35 : 1;
              eng.hitEnemy(e, Math.round(dmg * bonus), "reportbeam", 55);
            }
          }
        }
      }
    }
  }
}

// ==================== 清爽防遮挡地面法阵层（永远画在角色/怪物/敌弹下方！） ====================
export function renderGroundWeaponEffects(ctx, eng) {
  const vis = eng.vfxOpacity ?? 0.58;
  const pieRing = assets.get("vfx_pie_ring");
  const domRing = assets.get("vfx_domain_ring");

  // 1. QQ 群禁言镂空符文外环
  for (const dw of eng.domainWaves) {
    const p = 1 - dw.life / dw.maxLife;
    const curR = dw.r * (0.4 + 0.6 * p);
    ctx.save();
    ctx.globalAlpha = clamp((1 - p) * vis * 0.95, 0, 0.72);
    ctx.translate(dw.x, dw.y);
    if (domRing) {
      ctx.rotate(p * 0.9);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(domRing, -curR, -curR, curR * 2, curR * 2);
    } else {
      ctx.strokeStyle = dw.evolved ? "#ffe066" : "#b87aff";
      ctx.lineWidth = dw.evolved ? 3 : 2;
      ctx.beginPath();
      ctx.arc(0, 0, curR, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 2. 空头大饼镂空法阵外环（绝对无糊屏实心色块！）
  for (const z of eng.zones) {
    const a = Math.min(1, z.life / 0.55);
    ctx.save();
    ctx.globalAlpha = a * vis * 0.85;
    ctx.translate(z.x, z.y);
    if (pieRing) {
      ctx.rotate((z.rot || 0) + eng.time * (z.evolved ? 0.9 : 0.45));
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(pieRing, -z.r, -z.r, z.r * 2, z.r * 2);
    } else {
      ctx.strokeStyle = z.evolved ? "#ffcf5c" : "#ff9447";
      ctx.lineWidth = 2.5;
      ctx.setLineDash([10, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, z.r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 3. 白嫖场照闪光雷清爽细环
  for (const fr of eng.flashRings) {
    const p = 1 - fr.life / fr.maxLife;
    ctx.save();
    ctx.globalAlpha = clamp((1 - p) * vis * 1.15, 0, 0.78);
    ctx.strokeStyle = fr.evolved ? "#fff2a8" : "#9ce6ff";
    ctx.lineWidth = fr.evolved ? 3.5 : 2.5;
    ctx.beginPath();
    ctx.arc(fr.x, fr.y, fr.r * (0.5 + 0.5 * p), 0, Math.PI * 2);
    ctx.stroke();
    // 十字星芒细线
    const s = fr.r * 0.42 * (1 - p * 0.5);
    ctx.beginPath();
    ctx.moveTo(fr.x - s, fr.y); ctx.lineTo(fr.x + s, fr.y);
    ctx.moveTo(fr.x, fr.y - s); ctx.lineTo(fr.x, fr.y + s);
    ctx.stroke();
    ctx.restore();
  }
}

// ==================== 前景投射物与轻量化刀光层（永远在敌弹幕下方，绝不遮挡敌弹！） ====================
export function renderWeaponEffects(ctx, eng) {
  const vis = eng.vfxOpacity ?? 0.58;

  // 1. 清爽版飞旋假良心报飞镖
  const paperIcon = assets.get("vfx_paper_clean") || assets.get("w_paper");
  for (const ob of eng.orbits) {
    ctx.save();
    ctx.globalAlpha = clamp(vis + 0.28, 0.45, 0.92);
    ctx.translate(ob.x, ob.y);
    ctx.rotate(ob.angle * 2.8);
    if (paperIcon) {
      ctx.imageSmoothingEnabled = false;
      const sz = ob.r * 2.1;
      ctx.drawImage(paperIcon, -sz / 2, -sz / 2, sz, sz);
    } else {
      ctx.strokeStyle = ob.evolved ? "#ffe066" : "#f5ecd7";
      ctx.lineWidth = 2.5;
      ctx.strokeRect(-ob.r, -ob.r * 0.55, ob.r * 2, ob.r * 1.1);
    }
    ctx.restore();
  }

  // 2. 清爽版一键拉黑纤细护盾（自动按贴图长边切向横挡外圈！）
  const blockIcon = assets.get("vfx_block_clean");
  for (const bw of eng.blockWalls) {
    ctx.save();
    ctx.globalAlpha = clamp(vis + 0.3, 0.5, 0.92);
    ctx.translate(bw.x, bw.y);
    if (blockIcon) {
      ctx.rotate(blockIcon.height > blockIcon.width ? bw.ang : bw.ang + Math.PI / 2);
      ctx.imageSmoothingEnabled = false;
      const longSide = bw.r * 2.2;
      const scale = longSide / Math.max(blockIcon.width, blockIcon.height);
      const w = blockIcon.width * scale;
      const h = blockIcon.height * scale;
      ctx.drawImage(blockIcon, -w / 2, -h / 2, w, h);
    } else {
      ctx.rotate(bw.ang + Math.PI / 2);
      ctx.strokeStyle = bw.evolved ? "#ffe066" : "#ff4d64";
      ctx.lineWidth = 3;
      ctx.strokeRect(-bw.r, -5, bw.r * 2, 10);
    }
    ctx.restore();
  }

  // 3. 幻影龙小弟冲锋军团
  const xdImg = assets.get("npc_xiaodi");
  for (const sm of eng.summons) {
    ctx.save();
    ctx.translate(sm.x, sm.y);
    ctx.globalAlpha = clamp(vis + 0.2, 0.42, 0.85);
    if (xdImg) {
      ctx.imageSmoothingEnabled = false;
      if (sm.vx < 0) ctx.scale(-1, 1);
      const h = 36;
      const w = (xdImg.width / xdImg.height) * h;
      ctx.drawImage(xdImg, -w / 2, -h + 4, w, h);
    }
    ctx.restore();
  }

  // 4. 抛物线白嫖礼盒炸弹
  const giftIcon = assets.get("w_giftbox");
  for (const tb of eng.thrownBombs) {
    const p = clamp(tb.t / tb.dur, 0, 1);
    const x = tb.sx + (tb.tx - tb.sx) * p;
    const y = tb.sy + (tb.ty - tb.sy) * p - Math.sin(p * Math.PI) * 72;
    ctx.save();
    ctx.globalAlpha = clamp(vis + 0.3, 0.5, 0.95);
    ctx.translate(x, y);
    ctx.rotate(p * 8);
    if (giftIcon) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(giftIcon, -12, -12, 24, 24);
    } else {
      ctx.fillStyle = tb.evolved ? "#ffe066" : "#ff4d64";
      ctx.fillRect(-9, -9, 18, 18);
    }
    ctx.restore();
  }

  // 5. 清爽纤细刀光弧（大幅减薄线宽防遮挡！）
  for (const s of eng.slashes) {
    const a = clamp(s.life / s.maxLife, 0, 1);
    ctx.save();
    ctx.globalAlpha = a * vis * 0.9;
    ctx.strokeStyle = s.evolved ? "#ffcf5c" : "#ff4058";
    ctx.lineWidth = s.evolved ? 6.5 : 4.5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, s.a0, s.a1);
    ctx.stroke();
    ctx.strokeStyle = "#fff6de";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }

  // 6. 反手举报细长激光脉冲线
  for (const lb of eng.laserBeams) {
    const a = clamp(lb.life / lb.maxLife, 0, 1);
    ctx.save();
    ctx.globalAlpha = a * clamp(vis + 0.2, 0.45, 0.88);
    ctx.strokeStyle = lb.evolved ? "#ffcf5c" : "#ff4468";
    ctx.lineWidth = lb.evolved ? 5.5 : 3.5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(lb.x1, lb.y1);
    ctx.lineTo(lb.x2, lb.y2);
    ctx.stroke();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
  }

  // 7. 玩家弹幕（造谣手机、空头支票、透视小作文波、山寨假发丝刃、漫展通票刃）
  for (const pr of eng.projectiles) {
    ctx.save();
    ctx.globalAlpha = clamp(vis + 0.25, 0.42, 0.9);
    ctx.translate(pr.x, pr.y);
    ctx.rotate(pr.boomerang || pr.spiral ? eng.time * 16 : Math.atan2(pr.vy, pr.vx));
    if (pr.kind === "phone" || pr.kind === "phone_evo") {
      ctx.fillStyle = pr.kind === "phone_evo" ? "#66e3ff" : "#3a4973";
      ctx.fillRect(-9, -4.5, 18, 9);
      ctx.strokeStyle = pr.kind === "phone_evo" ? "#ffe066" : "#ff4d64";
      ctx.lineWidth = 1.6;
      ctx.strokeRect(-9, -4.5, 18, 9);
    } else if (pr.kind === "essay" || pr.kind === "essay_evo") {
      // 透明细边小作文冲击弧线，不再画大白实心块！
      ctx.globalAlpha = clamp(vis * 0.72, 0.24, 0.55);
      ctx.strokeStyle = pr.kind === "essay_evo" ? "#ffe066" : "#80c4ff";
      ctx.lineWidth = pr.kind === "essay_evo" ? 4.5 : 3;
      ctx.beginPath();
      ctx.arc(-8, 0, pr.r, -0.95, 0.95);
      ctx.stroke();
    } else if (pr.kind === "coswig" || pr.kind === "coswig_evo") {
      ctx.strokeStyle = pr.kind === "coswig_evo" ? "#ff9ef5" : "#a892ff";
      ctx.lineWidth = pr.kind === "coswig_evo" ? 4 : 3;
      ctx.beginPath();
      ctx.moveTo(-14, -3);
      ctx.quadraticCurveTo(0, 6, 14, -2);
      ctx.stroke();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.2;
      ctx.stroke();
    } else if (pr.kind === "ticket" || pr.kind === "ticket_evo") {
      ctx.strokeStyle = pr.kind === "ticket_evo" ? "#72f5e8" : "#ff85a1";
      ctx.fillStyle = pr.kind === "ticket_evo" ? "rgba(114,245,232,0.3)" : "rgba(255,133,161,0.28)";
      ctx.lineWidth = 2;
      ctx.fillRect(-pr.r * 0.85, -5, pr.r * 1.7, 10);
      ctx.strokeRect(-pr.r * 0.85, -5, pr.r * 1.7, 10);
    } else {
      ctx.strokeStyle = pr.kind === "check_evo" ? "#ff7a5c" : "#ffe082";
      ctx.fillStyle = pr.kind === "check_evo" ? "rgba(255,82,71,0.34)" : "rgba(255,224,130,0.28)";
      ctx.lineWidth = 2;
      ctx.fillRect(-pr.r * 0.8, -pr.r * 0.45, pr.r * 1.6, pr.r * 0.9);
      ctx.strokeRect(-pr.r * 0.8, -pr.r * 0.45, pr.r * 1.6, pr.r * 0.9);
    }
    ctx.restore();
  }

  // 8. 背刺暗杀交叉刃闪光
  for (const bs of eng.backstabFlashes) {
    const a = clamp(bs.life / bs.maxLife, 0, 1);
    ctx.save();
    ctx.globalAlpha = a * clamp(vis + 0.25, 0.45, 0.85);
    ctx.translate(bs.x, bs.y);
    ctx.strokeStyle = bs.evolved ? "#c878ff" : "#62f5a8";
    ctx.lineWidth = bs.evolved ? 4 : 3;
    ctx.beginPath();
    ctx.moveTo(-18, -18); ctx.lineTo(18, 18);
    ctx.moveTo(18, -18); ctx.lineTo(-18, 18);
    ctx.stroke();
    ctx.restore();
  }

  // 9. 细锐版毒誓反噬天雷（不再遮天蔽日！）
  for (const l of eng.lightnings) {
    const a = clamp(l.life / l.maxLife, 0, 1);
    ctx.save();
    ctx.globalAlpha = a * vis * 0.95;
    ctx.strokeStyle = l.evolved ? "#ffe066" : "#c878ff";
    ctx.lineWidth = l.evolved ? 5 : 3.5;
    ctx.beginPath();
    ctx.moveTo(l.x + (Math.random() - 0.5) * 16, l.y - 360);
    ctx.lineTo(l.x - 10, l.y - 180);
    ctx.lineTo(l.x + 10, l.y - 85);
    ctx.lineTo(l.x, l.y);
    ctx.stroke();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(l.x, l.y, l.r * (1.08 - a * 0.25), 0, Math.PI * 2);
    ctx.strokeStyle = l.evolved ? "#ff685c" : "#e3a8ff";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }
}
