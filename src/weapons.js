// 12 大主动武器 + 12 大毁天灭地超武全自动发射与华丽像素特效模块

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

export function updateAllWeapons(eng, dt) {
  const p = eng.player;
  const st = eng.getStats();

  // 1. 双面黑心斩 / 血债断情灭世斩
  if (eng.weapons.blade) {
    const w = eng.weapons.blade;
    w.cd -= dt;
    if (w.cd <= 0) {
      const def = WEAPONS.blade;
      w.cd = (w.evolved ? 0.68 : def.baseCd * Math.pow(0.92, w.lv - 1)) * st.cdMult;
      const dmg = Math.round((w.evolved ? 70 : def.baseDmg * (1 + (w.lv - 1) * 0.28)) * st.dmgMult);
      const rad = (w.evolved ? 176 : def.baseArea * (1 + (w.lv - 1) * 0.11)) * st.areaMult;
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
    const orbCount = w.evolved ? 8 : 1 + w.lv + st.bonusProj;
    const radius = (w.evolved ? 120 : 68 + w.lv * 8) * st.areaMult;
    const speed = w.evolved ? 5.6 : 3.0 + w.lv * 0.36;
    const dmg = Math.round((w.evolved ? 46 : WEAPONS.paper.baseDmg * (1 + (w.lv - 1) * 0.28)) * st.dmgMult);

    if (w.evolved) {
      w.activeTimer = 99;
    } else if ((w.activeTimer || 0) > 0) {
      w.activeTimer -= dt;
    } else {
      w.cd -= dt;
      if (w.cd <= 0) {
        w.activeTimer = WEAPONS.paper.baseDur + w.lv * 0.35;
        w.cd = Math.max(0.95, WEAPONS.paper.baseCd * st.cdMult - 0.24 * w.lv);
      }
    }

    if ((w.activeTimer || 0) > 0) {
      w.angle = (w.angle || 0) + speed * dt;
      eng.orbits = [];
      for (let i = 0; i < orbCount; i++) {
        const a = w.angle + (i / orbCount) * Math.PI * 2;
        const ox = p.x + Math.cos(a) * radius;
        const oy = p.y - 20 + Math.sin(a) * radius;
        eng.orbits.push({ x: ox, y: oy, r: w.evolved ? 23 : 16, evolved: w.evolved, angle: a });
        eng.damageInCircle(ox, oy, w.evolved ? 35 : 26, dmg, "paper", 160, 0.22);
        // 超武报纸可震碎小型敌方弹幕！
        if (w.evolved) {
          for (const ep of eng.enemyProjs) {
            if (distSq(ox, oy, ep.x, ep.y) < 30 * 30) ep.life = 0;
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
      w.cd = (w.evolved ? 0.21 : WEAPONS.phone.baseCd * Math.pow(0.9, w.lv - 1)) * st.cdMult;
      const shots = w.evolved ? 2 + Math.floor(st.bonusProj * 0.7) : Math.min(6, 1 + Math.floor(w.lv / 2) + st.bonusProj);
      const dmg = Math.round((w.evolved ? 42 : WEAPONS.phone.baseDmg * (1 + (w.lv - 1) * 0.25)) * st.dmgMult);
      const pierce = w.evolved ? 5 : w.lv >= 3 ? 2 : 1;
      const targets = eng.findNearestEnemies(p.x, p.y, shots);
      for (let i = 0; i < shots; i++) {
        const tgt = targets[i % Math.max(1, targets.length)];
        const ang = tgt ? Math.atan2(tgt.y - p.y, tgt.x - p.x) + (i - (shots - 1) / 2) * 0.08 : (p.facing > 0 ? 0 : Math.PI);
        const spd = w.evolved ? 680 : 500;
        eng.projectiles.push({
          weaponId: "phone",
          kind: w.evolved ? "phone_evo" : "phone",
          x: p.x,
          y: p.y - 22,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          r: w.evolved ? 14 : 10,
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
      w.cd = (w.evolved ? 2.0 : WEAPONS.pie.baseCd * Math.pow(0.92, w.lv - 1)) * st.cdMult;
      const count = w.evolved ? 3 + Math.min(2, st.bonusProj) : 1 + Math.floor(w.lv / 2) + Math.min(2, st.bonusProj);
      const rad = (w.evolved ? 122 : 66 + w.lv * 9) * st.areaMult;
      const dmg = Math.round((w.evolved ? 35 : WEAPONS.pie.baseDmg * (1 + (w.lv - 1) * 0.28)) * st.dmgMult);
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const d = 90 + Math.random() * 195;
        eng.zones.push({
          weaponId: "pie",
          x: p.x + Math.cos(a) * d,
          y: p.y + Math.sin(a) * d,
          r: rad,
          dmg,
          tick: 0,
          life: w.evolved ? 5.0 : 3.2 + w.lv * 0.35,
          maxLife: w.evolved ? 5.0 : 3.2 + w.lv * 0.35,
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
      w.cd = (w.evolved ? 1.0 : WEAPONS.check.baseCd * Math.pow(0.93, w.lv - 1)) * st.cdMult;
      const count = w.evolved ? 3 + st.bonusProj : 1 + Math.floor(w.lv / 2) + st.bonusProj;
      const dmg = Math.round((w.evolved ? 72 : WEAPONS.check.baseDmg * (1 + (w.lv - 1) * 0.25)) * st.dmgMult);
      const nearest = eng.findNearestEnemies(p.x, p.y, count);
      for (let i = 0; i < count; i++) {
        const tgt = nearest[i % Math.max(1, nearest.length)];
        const ang = tgt ? Math.atan2(tgt.y - p.y, tgt.x - p.x) : Math.random() * Math.PI * 2;
        eng.projectiles.push({
          weaponId: "check",
          kind: w.evolved ? "check_evo" : "check",
          boomerang: true,
          x: p.x,
          y: p.y - 20,
          vx: Math.cos(ang) * 450,
          vy: Math.sin(ang) * 450,
          dirX: Math.cos(ang),
          dirY: Math.sin(ang),
          r: (w.evolved ? 25 : 15 + w.lv) * st.areaMult,
          dmg,
          pierce: 999,
          hitCooldowns: new Map(),
          life: 2.35,
        });
      }
    }
  }

  // 6. 毒誓反噬天雷 / 满门发誓天劫连雷
  if (eng.weapons.vow) {
    const w = eng.weapons.vow;
    w.cd -= dt;
    if (w.cd <= 0 && eng.enemies.length > 0) {
      w.cd = (w.evolved ? 1.2 : WEAPONS.vow.baseCd * Math.pow(0.9, w.lv - 1)) * st.cdMult;
      const strikes = w.evolved ? 6 + st.bonusProj : 1 + w.lv + st.bonusProj;
      const rad = (w.evolved ? 98 : 60 + w.lv * 6) * st.areaMult;
      const dmg = Math.round((w.evolved ? 122 : WEAPONS.vow.baseDmg * (1 + (w.lv - 1) * 0.3)) * st.dmgMult);
      const visible = eng.enemies.filter(
        (e) => !e.dead && Math.abs(e.x - p.x) < eng.viewW * 0.55 && Math.abs(e.y - p.y) < eng.viewH * 0.55
      );
      if (visible.length > 0) {
        sound.playThunder();
        eng.shake = Math.max(eng.shake, w.evolved ? 6.5 : 3.5);
        for (let i = 0; i < strikes; i++) {
          const alive = visible.filter((e) => !e.dead);
          if (alive.length === 0) break;
          const tgt = alive[Math.floor(Math.random() * alive.length)];
          eng.lightnings.push({ x: tgt.x, y: tgt.y, r: rad, life: 0.35, maxLife: 0.35, evolved: w.evolved });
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
      w.cd = (w.evolved ? 0.55 : WEAPONS.qqdomain.baseCd * Math.pow(0.91, w.lv - 1)) * st.cdMult;
      const rad = (w.evolved ? 185 : 108 + w.lv * 16) * st.areaMult;
      const dmg = Math.round((w.evolved ? 38 : WEAPONS.qqdomain.baseDmg * (1 + (w.lv - 1) * 0.28)) * st.dmgMult);
      eng.domainWaves.push({ x: p.x, y: p.y - 16, r: rad, evolved: w.evolved, life: 0.45, maxLife: 0.45 });

      const r2 = rad * rad;
      for (const e of eng.enemies) {
        if (e.dead) continue;
        if (distSq(p.x, p.y - 16, e.x, e.y - 12) <= r2) {
          eng.hitEnemy(e, dmg, "qqdomain", w.lv >= 4 || w.evolved ? 135 : 40);
          if (!e.isBoss) {
            e.slowTimer = Math.max(e.slowTimer, (w.evolved ? 1.3 : 0.75) * st.ccMult);
            if (w.lv >= 3 || w.evolved) {
              e.stunTimer = Math.max(e.stunTimer, (w.evolved ? 0.65 : 0.42) * st.ccMult);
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
    const count = w.evolved ? 6 : 1 + Math.min(3, w.lv) + Math.min(2, st.bonusProj);
    const radius = (w.evolved ? 94 : 74) * st.areaMult;
    const dmg = Math.round((w.evolved ? 48 : WEAPONS.blockwall.baseDmg * (1 + (w.lv - 1) * 0.26)) * st.dmgMult);

    w.angle = (w.angle || 0) + (w.evolved ? 2.4 : 1.75) * dt;
    if (w.evolved) w.activeTimer = 99;
    else if ((w.activeTimer || 0) > 0) w.activeTimer -= dt;
    else {
      w.cd -= dt;
      if (w.cd <= 0) {
        w.activeTimer = 3.1 + w.lv * 0.35;
        w.cd = Math.max(1.0, WEAPONS.blockwall.baseCd * st.cdMult - w.lv * 0.25);
      }
    }

    if ((w.activeTimer || 0) > 0) {
      eng.blockWalls = [];
      for (let i = 0; i < count; i++) {
        const a = w.angle + (i / count) * Math.PI * 2;
        const bx = p.x + Math.cos(a) * radius;
        const by = p.y - 18 + Math.sin(a) * radius;
        eng.blockWalls.push({ x: bx, y: by, ang: a, evolved: w.evolved, r: w.evolved ? 24 : 18 });
        // 拦截敌方弹幕
        for (const ep of eng.enemyProjs) {
          if (distSq(bx, by, ep.x, ep.y) < 30 * 30) {
            ep.life = 0;
            sound.playBlock();
          }
        }
        eng.damageInCircle(bx, by, w.evolved ? 34 : 26, dmg, "blockwall", w.evolved ? 280 : 210, 0.28);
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
      w.cd = (w.evolved ? 1.45 : WEAPONS.giftbox.baseCd * Math.pow(0.92, w.lv - 1)) * st.cdMult;
      const count = w.evolved ? 3 + Math.min(2, st.bonusProj) : 1 + Math.floor(w.lv / 2) + Math.min(2, st.bonusProj);
      const dmg = Math.round((w.evolved ? 86 : WEAPONS.giftbox.baseDmg * (1 + (w.lv - 1) * 0.28)) * st.dmgMult);
      const targets = eng.findNearestEnemies(p.x, p.y, count);
      for (let i = 0; i < count; i++) {
        const tgt = targets[i % Math.max(1, targets.length)];
        const tx = tgt ? tgt.x : p.x + (Math.random() - 0.5) * 260;
        const ty = tgt ? tgt.y : p.y + (Math.random() - 0.5) * 220;
        eng.thrownBombs.push({
          sx: p.x, sy: p.y - 24,
          tx, ty,
          t: 0, dur: 0.55,
          r: (w.evolved ? 102 : 70 + w.lv * 6) * st.areaMult,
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
      w.cd = (w.evolved ? 1.5 : WEAPONS.essay.baseCd * Math.pow(0.92, w.lv - 1)) * st.cdMult;
      const waves = w.evolved ? 4 : w.lv >= 4 ? 3 : w.lv >= 2 ? 2 : 1;
      const dmg = Math.round((w.evolved ? 56 : WEAPONS.essay.baseDmg * (1 + (w.lv - 1) * 0.27)) * st.dmgMult);
      // Lv3+ 或超武生成虚伪“装受害者”护盾
      if (w.evolved || w.lv >= 3) {
        p.shield = Math.min(45, Math.max(p.shield || 0, w.evolved ? 28 : 14));
      }
      const baseAng = p.facing > 0 ? 0 : Math.PI;
      for (let i = 0; i < waves; i++) {
        const ang = w.evolved
          ? (i / waves) * Math.PI * 2 + (w.spin || 0)
          : baseAng + (i === 1 ? Math.PI : i === 2 ? Math.PI * 0.5 : 0);
        const spd = w.evolved ? 370 : 320;
        eng.projectiles.push({
          weaponId: "essay",
          kind: w.evolved ? "essay_evo" : "essay",
          x: p.x,
          y: p.y - 20,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          r: (w.evolved ? 34 : 24 + w.lv * 2) * st.areaMult,
          dmg,
          pierce: 99,
          hitSet: new Set(),
          life: 1.5,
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
      w.cd = (w.evolved ? 0.92 : WEAPONS.backstab.baseCd * Math.pow(0.91, w.lv - 1)) * st.cdMult;
      const hits = w.evolved ? 6 + st.bonusProj : Math.min(4, 1 + Math.floor(w.lv / 2) + Math.min(2, st.bonusProj));
      const dmg = Math.round((w.evolved ? 118 : WEAPONS.backstab.baseDmg * (1 + (w.lv - 1) * 0.3)) * st.dmgMult);
      // 优先锁定屏幕内最高血量/红眼精英/Boss目标！
      const cands = eng.enemies
        .filter((e) => !e.dead && distSq(p.x, p.y, e.x, e.y) < 560 * 560)
        .sort((a, b) => (b.isBoss ? 99999 : b.isElite ? 9999 : b.hp) - (a.isBoss ? 99999 : a.isElite ? 9999 : a.hp));

      if (cands.length > 0) {
        sound.playBackstab();
        for (let i = 0; i < Math.min(hits, cands.length); i++) {
          const tgt = cands[i];
          const wasAlive = !tgt.dead;
          eng.hitEnemy(tgt, dmg, "backstab", 35, true); // forced crit multiplier!
          eng.backstabFlashes.push({
            x: tgt.x,
            y: tgt.y - tgt.drawH * 0.45,
            evolved: w.evolved,
            life: 0.28,
            maxLife: 0.28,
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
      w.cd = (w.evolved ? 1.55 : WEAPONS.megaphone.baseCd * Math.pow(0.92, w.lv - 1)) * st.cdMult;
      const count = w.evolved ? 6 + st.bonusProj : 1 + Math.floor((w.lv + 1) / 2) + Math.min(2, st.bonusProj);
      const dmg = Math.round((w.evolved ? 82 : WEAPONS.megaphone.baseDmg * (1 + (w.lv - 1) * 0.28)) * st.dmgMult * st.minionDmgMult);
      const rad = (w.evolved ? 84 : 54 + w.lv * 5) * st.areaMult;
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + Math.random() * 0.5;
        eng.summons.push({
          x: p.x + Math.cos(ang) * 28,
          y: p.y + Math.sin(ang) * 28,
          vx: Math.cos(ang) * 260,
          vy: Math.sin(ang) * 260,
          dmg,
          rad,
          evolved: w.evolved,
          trailCd: 0.15,
          life: 2.6,
        });
      }
    }
  }
}

export function renderWeaponEffects(ctx, eng) {
  // 1. QQ 群禁言结界脉冲波
  for (const dw of eng.domainWaves) {
    const p = 1 - dw.life / dw.maxLife;
    ctx.save();
    ctx.globalAlpha = clamp((1 - p) * 0.72, 0, 1);
    const curR = dw.r * (0.32 + 0.68 * p);
    const g = ctx.createRadialGradient(dw.x, dw.y, curR * 0.2, dw.x, dw.y, curR);
    g.addColorStop(0, "rgba(130, 56, 255, 0.04)");
    g.addColorStop(0.8, dw.evolved ? "rgba(255, 206, 78, 0.36)" : "rgba(164, 92, 255, 0.32)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(dw.x, dw.y, curR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = dw.evolved ? "#ffe066" : "#b87aff";
    ctx.lineWidth = dw.evolved ? 4 : 2.5;
    ctx.stroke();
    ctx.restore();
  }

  // 2. 空头大饼灼烧区 / 熔岩
  for (const z of eng.zones) {
    const a = Math.min(1, z.life / 0.6);
    ctx.save();
    ctx.globalAlpha = a * 0.74;
    const g = ctx.createRadialGradient(z.x, z.y, 10, z.x, z.y, z.r);
    g.addColorStop(0, z.evolved ? "rgba(255, 92, 42, 0.75)" : "rgba(255, 196, 66, 0.56)");
    g.addColorStop(0.7, z.evolved ? "rgba(210, 24, 58, 0.45)" : "rgba(224, 96, 42, 0.3)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = z.evolved ? "#ffcf5c" : "#ff9447";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  // 3. 飞旋假良心报
  const paperIcon = assets.get("w_paper");
  for (const ob of eng.orbits) {
    ctx.save();
    ctx.translate(ob.x, ob.y);
    ctx.rotate(ob.angle * 2.5);
    if (paperIcon && !ob.evolved) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(paperIcon, -ob.r, -ob.r, ob.r * 2, ob.r * 2);
    } else {
      ctx.fillStyle = ob.evolved ? "#ffe066" : "#f5ecd7";
      ctx.fillRect(-ob.r, -ob.r * 0.72, ob.r * 2, ob.r * 1.44);
      ctx.strokeStyle = ob.evolved ? "#ff3b52" : "#222638";
      ctx.lineWidth = 2.5;
      ctx.strokeRect(-ob.r, -ob.r * 0.72, ob.r * 2, ob.r * 1.44);
      ctx.fillStyle = ob.evolved ? "#c92038" : "#3a425c";
      ctx.fillRect(-ob.r * 0.65, -4, ob.r * 1.3, 3);
    }
    ctx.restore();
  }

  // 4. 一键拉黑红叹号墙
  for (const bw of eng.blockWalls) {
    ctx.save();
    ctx.translate(bw.x, bw.y);
    ctx.rotate(bw.ang + Math.PI / 2);
    ctx.fillStyle = bw.evolved ? "#ff2e4d" : "#d9253f";
    ctx.fillRect(-bw.r, -8, bw.r * 2, 16);
    ctx.strokeStyle = bw.evolved ? "#ffe066" : "#fff2dc";
    ctx.lineWidth = 2.5;
    ctx.strokeRect(-bw.r, -8, bw.r * 2, 16);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 12px Microsoft YaHei, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("!", 0, 1);
    ctx.restore();
  }

  // 5. 幻影龙小弟冲锋军团
  const xdImg = assets.get("npc_xiaodi");
  for (const sm of eng.summons) {
    ctx.save();
    ctx.translate(sm.x, sm.y);
    ctx.globalAlpha = 0.85;
    if (sm.evolved) {
      ctx.strokeStyle = "#ffe066";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, -18, 22, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (xdImg) {
      ctx.imageSmoothingEnabled = false;
      if (sm.vx < 0) ctx.scale(-1, 1);
      const h = 40;
      const w = (xdImg.width / xdImg.height) * h;
      ctx.drawImage(xdImg, -w / 2, -h + 4, w, h);
    } else {
      ctx.fillStyle = "#5ef2a8";
      ctx.beginPath();
      ctx.arc(0, -12, 12, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 6. 抛物线白嫖礼盒炸弹
  const giftIcon = assets.get("w_giftbox");
  for (const tb of eng.thrownBombs) {
    const p = clamp(tb.t / tb.dur, 0, 1);
    const x = tb.sx + (tb.tx - tb.sx) * p;
    const y = tb.sy + (tb.ty - tb.sy) * p - Math.sin(p * Math.PI) * 78;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(p * 8);
    if (giftIcon) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(giftIcon, -14, -14, 28, 28);
    } else {
      ctx.fillStyle = tb.evolved ? "#ffe066" : "#ff4d64";
      ctx.fillRect(-10, -10, 20, 20);
    }
    ctx.restore();
  }

  // 7. 刀光弧
  for (const s of eng.slashes) {
    const a = clamp(s.life / s.maxLife, 0, 1);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.strokeStyle = s.evolved ? "#ffcf5c" : "#ff3650";
    ctx.lineWidth = s.evolved ? 14 : 9;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, s.a0, s.a1);
    ctx.stroke();
    ctx.strokeStyle = "#fff6de";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }

  // 8. 玩家弹幕（造谣手机、回旋支票、小作文洗白波）
  for (const pr of eng.projectiles) {
    ctx.save();
    ctx.translate(pr.x, pr.y);
    ctx.rotate(pr.boomerang ? eng.time * 16 : Math.atan2(pr.vy, pr.vx));
    if (pr.kind === "phone" || pr.kind === "phone_evo") {
      ctx.fillStyle = pr.kind === "phone_evo" ? "#66e3ff" : "#3a4973";
      ctx.fillRect(-11, -6, 22, 12);
      ctx.strokeStyle = pr.kind === "phone_evo" ? "#ffe066" : "#ff4d64";
      ctx.lineWidth = 2;
      ctx.strokeRect(-11, -6, 22, 12);
    } else if (pr.kind === "essay" || pr.kind === "essay_evo") {
      ctx.fillStyle = pr.kind === "essay_evo" ? "rgba(255, 245, 190, 0.9)" : "rgba(220, 232, 255, 0.85)";
      ctx.fillRect(-8, -pr.r, 16, pr.r * 2);
      ctx.strokeStyle = pr.kind === "essay_evo" ? "#ff5268" : "#68b5ff";
      ctx.lineWidth = 2.5;
      ctx.strokeRect(-8, -pr.r, 16, pr.r * 2);
    } else {
      ctx.fillStyle = pr.kind === "check_evo" ? "#ff5247" : "#ffe082";
      ctx.fillRect(-pr.r, -pr.r * 0.58, pr.r * 2, pr.r * 1.16);
      ctx.strokeStyle = pr.kind === "check_evo" ? "#fff5be" : "#8f2130";
      ctx.lineWidth = 2.5;
      ctx.strokeRect(-pr.r, -pr.r * 0.58, pr.r * 2, pr.r * 1.16);
    }
    ctx.restore();
  }

  // 9. 背刺暗杀交叉刃闪光
  for (const bs of eng.backstabFlashes) {
    const a = clamp(bs.life / bs.maxLife, 0, 1);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(bs.x, bs.y);
    ctx.strokeStyle = bs.evolved ? "#c878ff" : "#62f5a8";
    ctx.lineWidth = bs.evolved ? 6 : 4;
    ctx.beginPath();
    ctx.moveTo(-24, -24);
    ctx.lineTo(24, 24);
    ctx.moveTo(24, -24);
    ctx.lineTo(-24, 24);
    ctx.stroke();
    ctx.restore();
  }

  // 10. 毒誓反噬天雷
  for (const l of eng.lightnings) {
    const a = clamp(l.life / l.maxLife, 0, 1);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.strokeStyle = l.evolved ? "#ffe066" : "#c878ff";
    ctx.lineWidth = l.evolved ? 10 : 6;
    ctx.beginPath();
    ctx.moveTo(l.x + (Math.random() - 0.5) * 20, l.y - 420);
    ctx.lineTo(l.x - 14, l.y - 210);
    ctx.lineTo(l.x + 12, l.y - 95);
    ctx.lineTo(l.x, l.y);
    ctx.stroke();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(l.x, l.y, l.r * (1.15 - a * 0.3), 0, Math.PI * 2);
    ctx.strokeStyle = l.evolved ? "#ff685c" : "#e3a8ff";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }
}
