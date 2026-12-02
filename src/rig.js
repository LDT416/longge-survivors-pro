// 主角小饿龙（多皮肤+骨骼动画）与随行「龙小弟」渲染器

import { assets } from "./assets.js";

function drawPart(ctx, img, x, y, w, h, px, py, ang = 0) {
  if (!img) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.drawImage(img, -px * w, -py * h, w, h);
  ctx.restore();
}

export function drawLonggeSurvivor(ctx, p) {
  const scale = p.scale ?? 0.9;
  const facing = p.facing ?? 1;
  const t = p.animTime ?? 0;
  const moving = !!p.moving;
  const dashing = (p.dashTimer ?? 0) > 0;
  const mood = p.mood ?? "normal";
  const skinId = p.skin ?? "default";

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(facing * scale, scale);
  ctx.imageSmoothingEnabled = false;

  // 脚底阴影
  ctx.fillStyle = "rgba(0, 0, 0, 0.48)";
  ctx.beginPath();
  ctx.ellipse(0, 2, 19, 7.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // 虚伪护盾外环（由小作文/哭惨面具提供）
  if ((p.shield || 0) > 0) {
    ctx.strokeStyle = "rgba(154, 224, 255, 0.72)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, -28, 30 + Math.sin(t * 7) * 2, 0, Math.PI * 2);
    ctx.stroke();
  }

  if ((p.invulnTimer ?? 0) > 0 && !dashing && Math.floor(t * 24) % 2 === 0) {
    ctx.globalAlpha = 0.56;
  }
  if ((p.hitFlash ?? 0) > 0) {
    ctx.strokeStyle = "rgba(255, 90, 108, 0.85)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, -26, 26, 0, Math.PI * 2);
    ctx.stroke();
  }

  const cyc = t * 15.5;
  const ridingEbike = (p.ebikeTimer ?? 0) > 0;
  const bob = ridingEbike ? Math.sin(t * 28) * 1.4 : moving ? Math.abs(Math.sin(cyc)) * -3.5 : Math.sin(t * 4) * 1.4;
  ctx.translate(0, bob);

  // 骑乘龙哥二手电瓶车时：在脚下绘制车灯微光、组合技专属细环与酷炫小电驴像素贴图，并把龙哥抬高坐上车座！
  const ebikeImg = ridingEbike ? assets.get("item_ebike") : null;
  if (ridingEbike) {
    ctx.save();
    const cid = p.comboId || "";
    ctx.fillStyle =
      cid === "ice_ebike" ? "rgba(130, 232, 255, 0.22)" :
      cid === "thunder_ebike" ? "rgba(114, 240, 255, 0.22)" :
      cid === "bomb_ebike" ? "rgba(255, 110, 128, 0.22)" :
      "rgba(255, 236, 138, 0.16)";
    ctx.beginPath();
    ctx.moveTo(22, -18);
    ctx.lineTo(84, -34);
    ctx.lineTo(84, -2);
    ctx.closePath();
    ctx.fill();
    if (cid === "thunder_ebike" || cid === "ice_ebike" || cid === "bomb_ebike") {
      ctx.strokeStyle = cid === "ice_ebike" ? "#9ce6ff" : cid === "thunder_ebike" ? "#ffe066" : "#ff6884";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.arc(0, -16, 36 + Math.sin(t * 14) * 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (ebikeImg) {
      const eh = 50;
      const ew = (ebikeImg.width / ebikeImg.height) * eh;
      ctx.drawImage(ebikeImg, -ew / 2 + 4, -eh + 8, ew, eh);
    }
    ctx.restore();
    ctx.translate(0, -14);
  }
  if (dashing) {
    ctx.translate(0, -26);
    ctx.rotate((1 - (p.dashTimer / 0.28)) * Math.PI * 2);
    ctx.translate(0, 26);
  }

  // 非默认皮肤使用新绘全身皮肤精灵 + 动感倾斜跑动弹性变形；原皮使用精巧多部件骨骼！
  const skinImg = skinId !== "default" ? assets.get(`skin_${skinId}`) : null;
  if (skinImg) {
    const tilt = dashing ? 0.35 : moving ? Math.sin(cyc) * 0.08 : 0;
    const stretchY = moving ? 1 + Math.sin(cyc * 2) * 0.04 : 1;
    const stretchX = 2 - stretchY;
    ctx.save();
    ctx.rotate(tilt);
    ctx.scale(stretchX, stretchY);
    const dh = 74;
    const dw = (skinImg.width / skinImg.height) * dh;
    ctx.drawImage(skinImg, -dw / 2, -dh + 4, dw, dh);
    ctx.restore();
  } else {
    const headKey =
      mood === "smug" ? "head_smug" :
      mood === "panic" ? "head_panic" :
      mood === "hurt" ? "head_hurt" :
      mood === "defeated" ? "head_defeated" :
      "head_normal";
    const headImg = assets.get(headKey) || assets.get("head_normal");
    const torsoImg = assets.get("torso");
    const scarfImg = assets.get("scarf_tail");
    const armUpNear = assets.get("arm_upper_near");
    const armLoNear = assets.get("arm_lower_near");
    const handNear = assets.get("hand_near");
    const armUpFar = assets.get("arm_upper_far") || armUpNear;
    const armLoFar = assets.get("arm_lower_far") || armLoNear;
    const handFar = assets.get("hand_far") || handNear;
    const thighNear = assets.get("leg_thigh_near");
    const shinNear = assets.get("leg_shin_shoe_near");
    const thighFar = assets.get("leg_thigh_far") || thighNear;
    const shinFar = assets.get("leg_shin_shoe_far") || shinNear;
    const bladeImg = assets.get("w_blade");

    const bodyTilt = dashing ? 0.35 : moving ? 0.14 : 0;
    const scarfAng = dashing ? -0.55 : moving ? -0.25 + Math.sin(cyc) * 0.24 : Math.sin(t * 4.5) * 0.12;
    const thighR = moving ? Math.sin(cyc) * 0.72 : 0.08;
    const shinR = moving ? Math.max(0, -Math.cos(cyc)) * 0.72 : 0;
    const thighL = moving ? Math.sin(cyc + Math.PI) * 0.72 : -0.08;
    const shinL = moving ? Math.max(0, -Math.cos(cyc + Math.PI)) * 0.72 : 0;
    const armFar = moving ? Math.sin(cyc) * 0.65 : 0.2;
    const armNear = moving ? Math.sin(cyc + Math.PI) * 0.45 - 0.15 : -0.15;

    const hipX = -1;
    const hipY = -20;

    // 远手
    ctx.save();
    ctx.translate(hipX + 2, hipY - 17);
    ctx.rotate(bodyTilt + armFar);
    drawPart(ctx, armUpFar, 0, 0, 11, 17, 0.48, 0.16, 0);
    ctx.translate(0, 12);
    drawPart(ctx, armLoFar, 0, 0, 8, 14, 0.5, 0.15, -0.2);
    drawPart(ctx, handFar, 0, 11, 8, 9, 0.5, 0.2, 0);
    ctx.restore();

    // 围巾
    ctx.save();
    ctx.translate(hipX - 6, hipY - 21);
    ctx.rotate(bodyTilt * 0.5 + scarfAng);
    drawPart(ctx, scarfImg, 0, 0, 34, 16, 0.92, 0.35, 0);
    ctx.restore();

    // 远腿
    ctx.save();
    ctx.translate(hipX + 4, hipY);
    ctx.rotate(thighL);
    drawPart(ctx, thighFar, 0, 0, 13, 15, 0.48, 0.15, 0);
    ctx.translate(0, 10);
    ctx.rotate(shinL);
    drawPart(ctx, shinFar, 0, 0, 14, 15, 0.38, 0.18, 0);
    ctx.restore();

    // 近腿
    ctx.save();
    ctx.translate(hipX - 4, hipY);
    ctx.rotate(thighR);
    drawPart(ctx, thighNear, 0, 0, 14, 16, 0.48, 0.15, 0);
    ctx.translate(0, 10);
    ctx.rotate(shinR);
    drawPart(ctx, shinNear, 0, 0, 15, 16, 0.38, 0.18, 0);
    ctx.restore();

    // 躯干+头+武器
    ctx.save();
    ctx.translate(hipX, hipY - 4);
    ctx.rotate(bodyTilt);
    drawPart(ctx, torsoImg, 0, 0, 29, 31, 0.52, 0.78, 0);

    ctx.save();
    ctx.translate(2, -24);
    let headW = 37, headH = 34, headPivotY = 0.78;
    if (mood === "hurt") { headW = 40; headH = 37; headPivotY = 0.82; }
    else if (mood === "defeated") { headW = 42; headH = 36; headPivotY = 0.80; }
    else if (mood === "smug" || mood === "panic") { headW = 38; headH = 35; headPivotY = 0.79; }
    drawPart(ctx, headImg, 0, 0, headW, headH, 0.52, headPivotY, 0);
    ctx.restore();

    ctx.save();
    ctx.translate(-3, -15);
    ctx.rotate(armNear);
    drawPart(ctx, armUpNear, 0, 0, 12, 18, 0.48, 0.16, 0);
    ctx.translate(0, 12);
    drawPart(ctx, armLoNear, 0, 0, 8.5, 14, 0.5, 0.15, -0.35);
    ctx.translate(2, 11);
    if (bladeImg) {
      drawPart(ctx, bladeImg, 0, 0, 28, 28, 0.28, 0.5, -0.35);
    }
    drawPart(ctx, handNear, 0, 0, 8.5, 9, 0.5, 0.25, 0);
    ctx.restore();

    ctx.restore(); // torso
  }

  ctx.restore();
}

export function drawHudPortrait(canvas, mood = "normal", skinId = "default") {
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = false;
  const key =
    mood === "smug" ? "head_smug" :
    mood === "panic" ? "head_panic" :
    mood === "hurt" ? "head_hurt" :
    mood === "defeated" ? "head_defeated" :
    skinId !== "default" ? `skin_${skinId}` :
    "head_normal";
  const img = assets.get(key) || assets.get("head_normal");
  if (!img) return;
  const maxW = canvas.width - 6;
  const maxH = canvas.height - 6;
  const r = Math.min(maxW / img.width, maxH / img.height);
  const dw = img.width * r;
  const dh = img.height * r;
  ctx.drawImage(img, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
}
