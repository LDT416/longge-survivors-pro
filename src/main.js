// 《卖报纸的小饿龙：无尽清算猎人 Pro》主控状态机 + 排行榜PK + 图鉴 + 全屏单指 360° 摇杆

import { assets, iconImgTag } from "./assets.js";
import { sound } from "./audio.js";
import { drawHudPortrait, drawLonggeSurvivor } from "./rig.js";
import { SurvivorEngine } from "./engine.js";
import {
  addEntryToLeaderboard,
  buildChallengeShareInfo,
  buildRoomInviteUrl,
  clearPersonalLeaderboard,
  createEntryFromSummary,
  formatRelativeTime,
  getProfile,
  getSortedLeaderboard,
  getUnlocks,
  normalizeRoomName,
  parseChallengeTokens,
  recordUnlock,
  saveProfile,
  submitEntryToCloud,
  syncRoomFromCloud,
} from "./leaderboard.js";
import {
  CHARACTER_SKINS,
  ENDINGS,
  ENDLESS_MODIFIERS,
  PASSIVES,
  SATIRE_CHARACTER_LORE,
  WEAPONS,
} from "./data.js";

const $ = (id) => document.getElementById(id);

const ui = {
  canvas: $("game-canvas"),
  joyRing: $("joy-ring"),
  joyKnob: $("joy-knob"),
  hud: $("hud"),
  xpFill: $("xp-fill"),
  xpLabel: $("xp-label"),
  hudPortrait: $("hud-portrait"),
  hpFill: $("hp-fill"),
  shieldFill: $("shield-fill"),
  hpText: $("hp-text"),
  weaponsSlots: $("weapons-slots"),
  passivesSlots: $("passives-slots"),
  timerText: $("timer-text"),
  stageSub: $("stage-sub"),
  endlessBadges: $("endless-badges"),
  killsText: $("kills-text"),
  coinsText: $("coins-text"),
  followersText: $("followers-text"),
  toastBar: $("toast-bar"),
  toastTitle: $("toast-title"),
  toastSub: $("toast-sub"),
  bossBar: $("boss-bar"),
  btnDash: $("btn-dash"),
  dashCdMask: $("dash-cd-mask"),
  dashCdNum: $("dash-cd-num"),
  btnMute: $("btn-mute"),

  titleScreen: $("title-screen"),
  titleHero: $("title-hero"),
  inputName: $("input-player-name"),
  inputRoom: $("input-player-room"),
  skinCards: $("skin-cards"),
  pkWelcomeBanner: $("pk-welcome-banner"),

  levelupModal: $("levelup-modal"),
  luTitle: $("lu-title"),
  luCards: $("lu-cards"),
  chestModal: $("chest-modal"),
  chestEyebrow: $("chest-eyebrow"),
  chestHeading: $("chest-heading"),
  chestRewards: $("chest-rewards"),

  npcModal: $("npc-modal"),
  npcAvatar: $("npc-avatar"),
  npcTitle: $("npc-title"),
  npcCoins: $("npc-coins"),
  npcQuote: $("npc-quote"),
  npcOptions: $("npc-options"),

  milestoneModal: $("milestone-modal"),
  leaderboardModal: $("leaderboard-modal"),
  cloudStatusPill: $("cloud-status-pill"),
  inputBoardRoom: $("input-board-room"),
  boardList: $("board-list"),
  inputImportPk: $("input-import-pk"),
  importMsg: $("import-msg"),
  chkUniquePlayer: $("chk-unique-player"),
  chkOnlyEndless: $("chk-only-endless"),
  chkShowNpc: $("chk-show-npc"),

  codexModal: $("codex-modal"),
  codexBody: $("codex-body"),
  pauseModal: $("pause-modal"),

  resultModal: $("result-modal"),
  resEyebrow: $("res-eyebrow"),
  resTitle: $("res-title"),
  resCgWrap: $("res-cg-wrap"),
  resCgImg: $("res-cg-img"),
  resStory: $("res-story"),
  resSummary: $("res-summary"),
  cloudSubmitStatus: $("cloud-submit-status"),
  shareFeedback: $("share-feedback"),
  resDpsList: $("res-dps-list"),
};

let state = "title"; // title | playing | levelup | chest | npc | milestone | paused | result
let modalOverlayOpen = null; // leaderboard | codex | null
let toastTimer = 0;
let lastMood = "";
let lastSlotHash = "";
let currentChoices = [];
let titleTime = 0;
let selectedSkin = getProfile().skin || "default";
let boardSortBy = "score";
let codexTab = "weapons";
let lastRunEntry = null;
let boardPollTimer = null;

function setScreen(next) {
  state = next;
  ui.titleScreen.classList.toggle("hidden", next !== "title");
  ui.levelupModal.classList.toggle("hidden", next !== "levelup");
  ui.chestModal.classList.toggle("hidden", next !== "chest");
  ui.npcModal.classList.toggle("hidden", next !== "npc");
  ui.milestoneModal.classList.toggle("hidden", next !== "milestone");
  ui.pauseModal.classList.toggle("hidden", next !== "paused");
  ui.resultModal.classList.toggle("hidden", next !== "result");
  ui.hud.classList.toggle("hidden", next === "title");
  if (next !== "playing") hideJoystick();
}

function showToast(title, sub, dur = 4.2) {
  ui.toastTitle.textContent = title;
  ui.toastSub.textContent = sub;
  ui.toastBar.classList.remove("hidden");
  toastTimer = dur;
}

function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtTime(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function copyTextSafe(text) {
  if (navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(text).then(() => true).catch(() => false);
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch {}
  document.body.removeChild(ta);
  return Promise.resolve(ok);
}

function safeImgHtml(key, style = "", alt = "") {
  const img = assets.get(key) || assets.get("head_normal");
  return img ? `<img src="${img.src}" style="${style}" alt="${escapeHtml(alt)}" loading="lazy" />` : "";
}

// ==================== 皮肤选择卡片 & 标题角色秀 ====================
function renderSkinCards() {
  ui.skinCards.innerHTML = CHARACTER_SKINS.map((sk) => {
    const imgObj = assets.get(sk.spriteKey) || assets.get("head_normal");
    const imgHtml = imgObj ? `<img src="${imgObj.src}" alt="${sk.name}" />` : "";
    const sel = sk.id === selectedSkin ? "selected" : "";
    return `
      <div class="skin-card ${sel}" data-skin="${sk.id}">
        ${imgHtml}
        <div>
          <div class="sk-name">${sk.name}</div>
          <div class="sk-desc">${sk.bonusDesc}</div>
        </div>
      </div>`;
  }).join("");

  ui.skinCards.querySelectorAll(".skin-card").forEach((el) => {
    el.addEventListener("click", () => {
      selectedSkin = el.dataset.skin;
      saveProfile({ skin: selectedSkin });
      renderSkinCards();
    });
  });
}

// ==================== 好友云端实时共享排行榜渲染与自动同步 ====================
function setCloudPill(mode, text) {
  if (!ui.cloudStatusPill) return;
  ui.cloudStatusPill.className = `cloud-pill ${mode}`;
  ui.cloudStatusPill.textContent = text;
}

function fmtClock(ts) {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
}

async function refreshCloudBoard(silent = false) {
  const room = normalizeRoomName(getProfile().room);
  if (!silent) setCloudPill("syncing", `🟡 正在拉取「${room}」实时云榜...`);
  const res = await syncRoomFromCloud(room);
  if (res.ok) {
    setCloudPill("online", `🟢 云端实时已同步 · 「${res.room}」(${res.remoteCount}条 · ${fmtClock(res.syncedAt)} · 每10秒自动刷新)`);
  } else {
    setCloudPill("offline", `⚪ 离线缓存模式 · 暂时无法连接云端 (${res.error})`);
  }
  if (modalOverlayOpen === "leaderboard") renderLeaderboard();
  return res;
}

function renderLeaderboard() {
  const profile = getProfile();
  const myName = profile.name;
  const myUid = profile.playerUid;
  const rows = getSortedLeaderboard({
    room: profile.room,
    sortBy: boardSortBy,
    includeNpc: ui.chkShowNpc.checked,
    filterEndless: ui.chkOnlyEndless.checked,
    uniqueByPlayer: ui.chkUniquePlayer?.checked ?? true,
  });

  if (rows.length === 0) {
    ui.boardList.innerHTML = `<div style="padding:24px;text-align:center;color:#9ba5c2;">当前云端房间「${escapeHtml(profile.room)}」暂无记录！打完一局会自动上传成为榜一！</div>`;
    return;
  }

  const head = `
    <div class="board-row header">
      <div>名次</div>
      <div>玩家 / 来源</div>
      <div>清算积分</div>
      <div>轮次 / 时长</div>
      <div>击杀</div>
      <div>结局与超武</div>
    </div>`;

  const body = rows.slice(0, 60).map((r, idx) => {
    const rankNum = idx + 1;
    const rankIconKey = rankNum === 1 ? "rank_gold" : rankNum === 2 ? "rank_silver" : rankNum === 3 ? "rank_bronze" : "";
    const rankImg = rankIconKey ? assets.get(rankIconKey) : null;
    const rankHtml = rankImg
      ? `<img src="${rankImg.src}" alt="#${rankNum}" />`
      : `#${rankNum}`;
    const isMe = !r.isNpc && ((r.uid && r.uid === myUid) || (!r.uid && r.name === myName));
    const tagHtml = r.isNpc
      ? `<span class="b-tag npc">靶子</span>`
      : isMe
        ? `<span class="b-tag">我</span>`
        : `<span class="b-tag friend">${r.isCloud ? "云端好友" : "好友"}</span>`;
    const rowCls = isMe ? "mine" : r.isNpc ? "" : "friend";
    const loopStr = r.endlessCycle > 0 ? `无尽${r.endlessCycle}轮 ` : "";
    const ago = r.isNpc ? "" : formatRelativeTime(r.createdAt);
    const agoHtml = ago ? `<span class="b-time-ago">${ago}</span>` : "";
    const wIcons = (r.weapons || []).slice(0, 3).map((wid) => {
      const def = WEAPONS[wid];
      return def ? iconImgTag(def.iconKey, "px-icon", def.name) : "";
    }).join("");
    return `
      <div class="board-row ${rowCls}">
        <div class="rank-badge">${rankHtml}</div>
        <div><strong>${escapeHtml(r.name)}</strong>${tagHtml}${agoHtml}</div>
        <div style="color:#ffe082;font-weight:900;">${r.score.toLocaleString()}</div>
        <div>${loopStr}${fmtTime(r.time)}</div>
        <div>${r.kills}</div>
        <div style="display:flex;align-items:center;gap:4px;">
          <span style="display:inline-flex;gap:2px;">${wIcons}</span>
          <span style="font-size:11px;color:#cfd6eb;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(r.endingTitle || (r.victory ? "通关" : "清算"))}</span>
        </div>
      </div>`;
  }).join("");

  ui.boardList.innerHTML = head + body;
}

function openLeaderboard() {
  modalOverlayOpen = "leaderboard";
  const curRoom = getProfile().room;
  if (ui.inputBoardRoom) ui.inputBoardRoom.value = curRoom;
  renderLeaderboard();
  ui.leaderboardModal.classList.remove("hidden");
  refreshCloudBoard(false);
  if (boardPollTimer) clearInterval(boardPollTimer);
  boardPollTimer = setInterval(() => {
    if (modalOverlayOpen === "leaderboard") refreshCloudBoard(true);
  }, 10000);
}

function closeLeaderboard() {
  modalOverlayOpen = null;
  ui.leaderboardModal.classList.add("hidden");
  if (boardPollTimer) {
    clearInterval(boardPollTimer);
    boardPollTimer = null;
  }
}

// ==================== 图鉴与多结局 CG 墙 ====================
function renderCodex() {
  if (codexTab === "weapons") {
    ui.codexBody.innerHTML = `<div class="codex-grid">${
      Object.values(WEAPONS).map((w) => {
        const ps = PASSIVES[w.pairPassive];
        return `
          <div class="codex-card">
            <div class="codex-icons-row">
              ${iconImgTag(w.iconKey, "px-icon", w.name)}
              <span>+</span>
              ${iconImgTag(ps.iconKey, "px-icon", ps.name)}
              <span>→</span>
              ${iconImgTag(w.evoIconKey, "px-icon", w.evoName)}
            </div>
            <div style="font-weight:900;color:#ffe7b8;font-size:13.5px;">${w.name} → ${w.evoName}</div>
            <div style="font-size:11.5px;color:#7ee8ff;">搭档被动：${ps.name}</div>
            <div style="font-size:11.5px;color:#cfd6eb;line-height:1.45;">${w.evoDesc}</div>
          </div>`;
      }).join("")
    }</div>`;
  } else if (codexTab === "lore") {
    ui.codexBody.innerHTML = `<div class="codex-grid">${
      SATIRE_CHARACTER_LORE.map((ch) => `
        <div class="codex-card">
          <div style="display:flex;align-items:center;gap:10px;">
            ${safeImgHtml(ch.avatarKey, "width:48px;height:48px;image-rendering:pixelated;object-fit:contain;background:#0c0f1b;border:1px solid #485175;border-radius:4px;", ch.name)}
            <div>
              <div style="font-weight:900;color:#ffe7b8;font-size:13.5px;">${ch.name}</div>
              <div style="font-size:11px;color:#ff99a4;">${ch.role}</div>
            </div>
          </div>
          <div style="font-size:12px;color:#d6ddf2;line-height:1.5;">${ch.bio}</div>
        </div>
      `).join("")
    }</div>`;
  } else {
    const unlocks = getUnlocks();
    ui.codexBody.innerHTML = `<div class="codex-grid">${
      Object.values(ENDINGS).map((ed) => {
        const got = unlocks.endings.includes(ed.id);
        const cgObj = assets.get(ed.cgKey);
        return `
          <div class="codex-cg-card ${got ? "" : "locked"}">
            ${cgObj ? `<img src="${cgObj.src}" alt="${ed.title}" />` : `<div style="height:130px;background:#0b0e18;display:flex;align-items:center;justify-content:center;color:#667;">CG 待解锁</div>`}
            <div style="margin-top:6px;font-size:11px;color:${ed.type === "victory" ? "#8ff7c5" : "#ff8e9e"};font-weight:800;">
              ${ed.badge} · ${got ? "已解锁" : "未达成"}
            </div>
            <div style="font-size:14px;font-weight:900;color:#ffe7b8;">${ed.title}</div>
            <div style="font-size:11.5px;color:#c7d1ee;line-height:1.45;margin-top:3px;">${ed.lines[0]}</div>
          </div>`;
      }).join("")
    }</div>`;
  }
}

function openCodex() {
  modalOverlayOpen = "codex";
  renderCodex();
  ui.codexModal.classList.remove("hidden");
}

function closeCodex() {
  modalOverlayOpen = null;
  ui.codexModal.classList.add("hidden");
}

// ==================== 引擎绑定 ====================
const engine = new SurvivorEngine(ui.canvas, {
  onHud({ player, bosses, time, stage, endlessMode, endlessCycle, endlessModifiers, followersCount, weapons, passives }) {
    const xpPct = Math.min(100, (player.xp / Math.max(1, player.xpNeed)) * 100);
    ui.xpFill.style.width = `${xpPct}%`;
    ui.xpLabel.textContent = `LV. ${player.level}`;

    const hpPct = Math.max(0, Math.min(100, (player.hp / Math.max(1, player.maxHp)) * 100));
    ui.hpFill.style.width = `${hpPct}%`;
    ui.shieldFill.style.width = `${Math.min(100, ((player.shield || 0) / Math.max(1, player.maxHp)) * 100)}%`;
    ui.hpText.textContent = player.shield > 0
      ? `${Math.ceil(player.hp)} + ${Math.ceil(player.shield)}盾`
      : `${Math.ceil(player.hp)} / ${player.maxHp}`;

    ui.timerText.textContent = fmtTime(time);
    ui.stageSub.textContent = endlessMode
      ? `无尽清算 Loop.${endlessCycle} · ${stage.name}`
      : `${stage.name} (目标 04:40)`;

    if (endlessModifiers && endlessModifiers.length > 0) {
      ui.endlessBadges.innerHTML = endlessModifiers.map((id) => {
        const m = ENDLESS_MODIFIERS.find((x) => x.id === id);
        return m ? `<span class="endless-badge" title="${m.desc}">${m.label}</span>` : "";
      }).join("");
    } else {
      ui.endlessBadges.innerHTML = "";
    }

    ui.killsText.textContent = String(player.kills);
    ui.coinsText.textContent = String(player.coins);
    ui.followersText.textContent = String(followersCount || 0);

    const cdPct = (player.dashCd / Math.max(0.5, player.dashMaxCd)) * 100;
    ui.dashCdMask.style.height = `${cdPct}%`;
    ui.dashCdNum.textContent = player.dashCd > 0.05 ? player.dashCd.toFixed(1) : "";

    if (player.mood !== lastMood) {
      lastMood = player.mood;
      drawHudPortrait(ui.hudPortrait, player.mood, player.skin);
    }

    const slotHash =
      Object.entries(weapons).map(([k, v]) => `${k}:${v.lv}:${v.evolved ? 1 : 0}`).join("|") +
      "#" +
      Object.entries(passives).map(([k, v]) => `${k}:${Math.floor(v)}`).join("|");

    if (slotHash !== lastSlotHash) {
      lastSlotHash = slotHash;
      ui.weaponsSlots.innerHTML = Object.entries(weapons).map(([k, v]) => {
        const d = WEAPONS[k];
        const ik = v.evolved ? d.evoIconKey : d.iconKey;
        return `<div class="slot-chip ${v.evolved ? "evolved" : ""}" title="${v.evolved ? d.evoName : d.name}">
          ${iconImgTag(ik, "px-icon", d.name)}
          <span class="slot-lv">${v.evolved ? "★" : v.lv}</span>
        </div>`;
      }).join("");
      ui.passivesSlots.innerHTML = Object.entries(passives)
        .filter(([, lv]) => lv >= 1)
        .map(([k, lv]) => {
          const d = PASSIVES[k];
          return `<div class="slot-chip passive" title="${d.name}">
            ${iconImgTag(d.iconKey, "px-icon", d.name)}
            <span class="slot-lv">${Math.floor(lv)}</span>
          </div>`;
        }).join("");
    }

    if (bosses && bosses.length > 0) {
      ui.bossBar.classList.remove("hidden");
      ui.bossBar.innerHTML = bosses.map((b) => `
        <div class="boss-row-item">
          <div class="boss-bar-head">
            <span>${b.name}${b.phase === 2 ? " 【觉醒二阶段】" : ""}</span>
            <span>${Math.max(0, Math.ceil(b.hp))} / ${b.maxHp}</span>
          </div>
          <div class="boss-track"><div class="boss-fill" style="width:${Math.max(0, (b.hp / b.maxHp) * 100)}%"></div></div>
        </div>
      `).join("");
    } else {
      ui.bossBar.classList.add("hidden");
    }
  },

  onToast(title, sub, dur) { showToast(title, sub, dur); },

  onLevelUp(choices, newLv) {
    currentChoices = choices;
    ui.luTitle.textContent = `厚脸皮升级至 Lv.${newLv} — 选择一项卑鄙强化`;
    ui.luCards.innerHTML = choices.map((c, idx) => `
      <button class="lu-card" data-idx="${idx}">
        <span class="lu-key">${idx + 1}</span>
        <div class="lu-icon-wrap">${iconImgTag(c.iconKey, "px-icon", c.name)}</div>
        <div class="lu-name">${c.name}</div>
        <div class="lu-tag">${c.tag}</div>
        <div class="lu-desc">${c.desc}</div>
        ${c.pairHint ? `<div class="lu-pair">${c.pairHint}</div>` : ""}
      </button>
    `).join("");
    ui.luCards.querySelectorAll(".lu-card").forEach((btn) => {
      btn.addEventListener("click", () => pickUpgrade(Number(btn.dataset.idx)));
    });
    setScreen("levelup");
  },

  onChest(rewards, hasEvo) {
    ui.chestEyebrow.textContent = hasEvo ? "🔥 超级进化触发！！BOSS 黄金宝箱" : "🏆 BOSS 清算黄金宝箱";
    ui.chestHeading.textContent = hasEvo ? "毁天灭地的十恶不赦超武诞生！" : "连刮带抢的厚脸皮战利品！";
    ui.chestRewards.innerHTML = rewards.map((r) => `
      <div class="chest-item ${r.isEvolution ? "evo" : ""}">
        <div class="ci-ic">${iconImgTag(r.iconKey, "px-icon", r.name)}</div>
        <div>
          <div class="ci-name">${r.name}</div>
          <div class="ci-tag">${r.tag}</div>
          <div class="ci-desc">${r.desc}</div>
        </div>
      </div>
    `).join("");
    setScreen("chest");
  },

  onNpcEvent(evt) {
    ui.npcAvatar.src = assets.getUrl("npc_xiaodi") || assets.getUrl("head_normal");
    ui.npcTitle.textContent = evt.title;
    ui.npcCoins.textContent = `当前持有昧心钱：${evt.coins}`;
    ui.npcQuote.textContent = evt.quote;
    ui.npcOptions.innerHTML = evt.options.map((op) => `
      <button class="npc-opt-btn" data-op="${op.id}" ${op.disabled ? "disabled" : ""}>
        <div class="no-lbl">${op.label}</div>
        <div class="no-desc">${op.desc}</div>
      </button>
    `).join("");
    ui.npcOptions.querySelectorAll(".npc-opt-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        setScreen("playing");
        engine.resolveNpcChoice(btn.dataset.op);
      });
    });
    setScreen("npc");
  },

  onMilestoneChoice(_sum, cycle = 0) {
    const titleEl = $("milestone-modal").querySelector(".ms-title");
    const exitBtn = $("btn-ms-exit");
    const endlessBtn = $("btn-ms-endless");
    if (cycle >= 1) {
      titleEl.textContent = `踏破无尽第 ${cycle} 轮双 Boss！要收手结算还是继续深化？`;
      exitBtn.textContent = "🚪 见好就收 · 解锁【无尽虚伪皇帝】真结局";
      endlessBtn.textContent = `🔥 挑战无尽第 ${cycle + 1} 轮（更强词条 + 宝箱！）`;
    } else {
      titleEl.textContent = "你击退了第一波前对象围猎——要继续狂妄下去吗？";
      exitBtn.textContent = "🚪 见好就收 · 进入【你真的赢了吗？】结局";
      endlessBtn.textContent = "🔥 拒绝收手！踏入无尽清算轮回 (+宝箱)";
    }
    setScreen("milestone");
  },

  onGameOver(summary) { showResult(false, summary); },
  onVictory(summary) { showResult(true, summary); },
});

function pickUpgrade(idx) {
  if (state !== "levelup" || !currentChoices[idx]) return;
  engine.applyUpgrade(currentChoices[idx]);
  currentChoices = [];
  setScreen("playing");
}

function closeChest() {
  if (state !== "chest") return;
  engine.paused = false;
  setScreen("playing");
}

function showResult(victory, sum) {
  setScreen("result");
  const ending = sum.ending || ENDINGS.death_wheel;
  ui.resEyebrow.textContent = ending.eyebrow;
  ui.resTitle.textContent = ending.title;

  const cg = assets.get(ending.cgKey);
  if (cg) {
    ui.resCgImg.src = cg.src;
    ui.resCgWrap.classList.remove("hidden");
  } else {
    ui.resCgWrap.classList.add("hidden");
  }

  ui.resStory.innerHTML = ending.lines.map((l) => `<p style="margin:4px 0;">${l}</p>`).join("");

  // 入榜、存档解锁并自动上传云端实时共享榜！
  const profile = getProfile();
  const entry = createEntryFromSummary(sum, profile.name, profile.room);
  lastRunEntry = entry;
  addEntryToLeaderboard(entry, profile.room);
  recordUnlock({ ...sum, score: entry.score });
  ui.shareFeedback.textContent = "";
  if (ui.cloudSubmitStatus) {
    ui.cloudSubmitStatus.style.color = "#ffe082";
    ui.cloudSubmitStatus.textContent = `🟡 正在自动同步成绩至云端共享榜「${profile.room}」...`;
    submitEntryToCloud(entry, profile.room).then((res) => {
      if (!ui.cloudSubmitStatus) return;
      if (res.ok) {
        const sorted = getSortedLeaderboard({ room: profile.room, sortBy: "score", includeNpc: false, uniqueByPlayer: true });
        const pos = sorted.findIndex((x) => (x.uid && x.uid === entry.uid) || x.id === entry.id) + 1;
        ui.cloudSubmitStatus.style.color = "#8ff7c5";
        ui.cloudSubmitStatus.textContent = `🟢 已实时同步至云端房间「${res.room}」！你在真人玩家中暂列第 ${pos || 1} 名（共 ${sorted.length} 位玩家上榜）`;
      } else {
        ui.cloudSubmitStatus.style.color = "#ff99a4";
        ui.cloudSubmitStatus.textContent = "⚪ 本局成绩已存本机；云端暂时不可达，可复制战绩链接发好友！";
      }
    });
  }

  let rank = "C · 街头被按住清算";
  if (sum.endlessCycle >= 2) rank = "EX · 无尽深渊不死老赖神";
  else if (victory && sum.evolvedCount >= 2) rank = "SSS · 十恶不赦超武之王";
  else if (victory) rank = "S · 铁皮厚脸皮幸存者";
  else if (sum.time >= 180) rank = "A · 暗巷资深逃犯";
  else if (sum.time >= 85) rank = "B · 写字楼甩锅老手";

  ui.resSummary.innerHTML = `
    <span>🏆 评级：<strong>${rank}</strong></span>
    <span>🎯 清算积分：<strong>${entry.score.toLocaleString()}</strong></span>
    <span>⏱ 存活：<strong>${fmtTime(sum.time)}</strong></span>
    <span>🔁 无尽轮次：<strong>${sum.endlessCycle}</strong></span>
    <span>💀 击杀：<strong>${sum.kills}</strong></span>
    <span>🔥 超武：<strong>${sum.evolvedCount}</strong></span>
  `;

  const maxDmg = Math.max(1, ...sum.weaponStats.map((w) => w.damage));
  ui.resDpsList.innerHTML = sum.weaponStats.map((w) => `
    <div class="dps-row">
      <div class="dps-name">${iconImgTag(w.iconKey, "px-icon", w.name)} ${w.name} ${w.evolved ? "★" : `Lv.${w.lv}`}</div>
      <div class="dps-bar-bg"><div class="dps-bar-fill" style="width:${(w.damage / maxDmg) * 100}%"></div></div>
      <div class="dps-val">${w.damage.toLocaleString()} (${w.dps}/s)</div>
    </div>
  `).join("");
}

function startGame() {
  sound.unlock();
  const nm = ui.inputName.value.trim();
  const rm = ui.inputRoom?.value.trim();
  saveProfile({
    ...(nm ? { name: nm } : {}),
    ...(rm !== undefined ? { room: normalizeRoomName(rm) } : {}),
  });
  lastMood = "";
  lastSlotHash = "";
  setScreen("playing");
  engine.startNewRun(selectedSkin);
}

// ==================== 全屏单指 360° 浮动虚拟摇杆 ====================
let joyPointerId = null;
let joyOriginX = 0;
let joyOriginY = 0;
const JOY_MAX_R = 46;

function hideJoystick() {
  joyPointerId = null;
  ui.joyRing.classList.add("hidden");
  engine.setJoystick(0, 0, false);
}

ui.canvas.addEventListener("pointerdown", (e) => {
  if (state !== "playing" || modalOverlayOpen) return;
  if (e.pointerType === "mouse" && e.button !== 0) return;
  e.preventDefault();
  sound.unlock();
  if (joyPointerId !== null) return;
  joyPointerId = e.pointerId;
  joyOriginX = e.clientX;
  joyOriginY = e.clientY;
  ui.canvas.setPointerCapture?.(e.pointerId);
  ui.joyRing.style.left = `${joyOriginX}px`;
  ui.joyRing.style.top = `${joyOriginY}px`;
  ui.joyKnob.style.transform = "translate(0px, 0px)";
  ui.joyRing.classList.remove("hidden");
  engine.setJoystick(0, 0, true);
}, { passive: false });

ui.canvas.addEventListener("pointermove", (e) => {
  if (e.pointerId !== joyPointerId || state !== "playing") return;
  e.preventDefault();
  const dx = e.clientX - joyOriginX;
  const dy = e.clientY - joyOriginY;
  const d = Math.hypot(dx, dy);
  const clamped = Math.min(JOY_MAX_R, d);
  const nx = d > 4 ? dx / d : 0;
  const ny = d > 4 ? dy / d : 0;
  ui.joyKnob.style.transform = `translate(${nx * clamped}px, ${ny * clamped}px)`;
  const mag = Math.min(1, d / JOY_MAX_R);
  engine.setJoystick(nx * mag, ny * mag, true);
}, { passive: false });

function endJoy(e) { if (e.pointerId === joyPointerId) hideJoystick(); }
ui.canvas.addEventListener("pointerup", endJoy);
ui.canvas.addEventListener("pointercancel", endJoy);

ui.btnDash.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  e.stopPropagation();
  sound.unlock();
  engine.triggerDash();
}, { passive: false });

// ==================== 键盘 & 各类弹窗绑定 ====================
window.addEventListener("keydown", (e) => {
  if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) {
    if (document.activeElement?.tagName !== "INPUT") e.preventDefault();
  }
  if (modalOverlayOpen) {
    if (e.code === "Escape") { closeLeaderboard(); closeCodex(); }
    return;
  }
  if (state === "levelup") {
    if (e.code === "Digit1") pickUpgrade(0);
    else if (e.code === "Digit2") pickUpgrade(1);
    else if (e.code === "Digit3") pickUpgrade(2);
    return;
  }
  if (state === "chest") {
    if (e.code === "Space" || e.code === "Enter") closeChest();
    return;
  }
  if (e.code === "Escape") {
    if (state === "playing") { engine.paused = true; engine.clearInput(); setScreen("paused"); }
    else if (state === "paused") { engine.paused = false; setScreen("playing"); }
    return;
  }
  if (state === "playing") {
    if (e.code === "Space" || e.code === "ShiftLeft" || e.code === "ShiftRight") engine.triggerDash();
    else engine.setKey(e.code, true);
  }
});

window.addEventListener("keyup", (e) => engine.setKey(e.code, false));
window.addEventListener("blur", () => { engine.clearInput(); hideJoystick(); });

$("btn-play").addEventListener("click", startGame);
$("btn-chest-ok").addEventListener("click", closeChest);
$("btn-ms-exit").addEventListener("click", () => engine.chooseMilestoneDecision(false));
$("btn-ms-endless").addEventListener("click", () => {
  engine.chooseMilestoneDecision(true);
  setScreen("playing");
});

$("btn-pause").addEventListener("click", () => {
  if (state === "playing") { engine.paused = true; engine.clearInput(); setScreen("paused"); }
});
$("btn-resume").addEventListener("click", () => { engine.paused = false; setScreen("playing"); });
$("btn-restart").addEventListener("click", startGame);
$("btn-to-title").addEventListener("click", () => { engine.running = false; sound.stopBgm(); setScreen("title"); });
$("btn-res-retry").addEventListener("click", startGame);
$("btn-res-title").addEventListener("click", () => { sound.stopBgm(); setScreen("title"); });
ui.btnMute.addEventListener("click", () => { ui.btnMute.textContent = sound.toggleMute() ? "🔇" : "🔊"; });

// 排行榜交互
$("btn-open-board").addEventListener("click", openLeaderboard);
$("btn-res-board").addEventListener("click", openLeaderboard);
$("btn-close-board").addEventListener("click", closeLeaderboard);
ui.chkUniquePlayer?.addEventListener("change", renderLeaderboard);
ui.chkOnlyEndless.addEventListener("change", renderLeaderboard);
ui.chkShowNpc.addEventListener("change", renderLeaderboard);
document.querySelectorAll(".tab-btn").forEach((b) => {
  b.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach((x) => x.classList.remove("active"));
    b.classList.add("active");
    boardSortBy = b.dataset.sort;
    renderLeaderboard();
  });
});

$("btn-sync-cloud")?.addEventListener("click", async () => {
  const newRoom = normalizeRoomName(ui.inputBoardRoom?.value);
  saveProfile({ room: newRoom });
  if (ui.inputRoom) ui.inputRoom.value = newRoom;
  if (ui.inputBoardRoom) ui.inputBoardRoom.value = newRoom;
  renderLeaderboard();
  await refreshCloudBoard(false);
});

$("btn-copy-room-link")?.addEventListener("click", async () => {
  const room = normalizeRoomName(ui.inputBoardRoom?.value || getProfile().room);
  saveProfile({ room });
  if (ui.inputRoom) ui.inputRoom.value = room;
  const inviteUrl = buildRoomInviteUrl(room);
  const text = `【卖报纸的小饿龙Pro】快来和我一起打云端实时好友排行榜！\n🌐 房间暗号：「${room}」\n👉 点链接自动加入同一实时榜单：${inviteUrl}`;
  const ok = await copyTextSafe(text);
  ui.importMsg.style.color = "#8ff7c5";
  ui.importMsg.textContent = ok
    ? `已复制房间「${room}」的实时云榜邀战链接！好友点开即进同房，打完自动同步比排名！`
    : `复制受限，请手动复制链接：${inviteUrl}`;
});

$("btn-import-pk").addEventListener("click", () => {
  const parsed = parseChallengeTokens(ui.inputImportPk.value);
  if (parsed.length === 0) {
    ui.importMsg.style.color = "#ff8c9b";
    ui.importMsg.textContent = "未能识别到有效的 LGP1 战绩挑战码或 ?pk= 链接，请完整复制整段发送信息！";
    return;
  }
  const room = getProfile().room;
  parsed.forEach((en) => addEntryToLeaderboard(en, room));
  ui.inputImportPk.value = "";
  ui.importMsg.style.color = "#8ff7c5";
  ui.importMsg.textContent = `成功导入 ${parsed.length} 位好友的战绩！排名已实时刷新！`;
  renderLeaderboard();
});

$("btn-copy-best-pk").addEventListener("click", async () => {
  const profile = getProfile();
  const mine = getSortedLeaderboard({ room: profile.room, sortBy: "score", includeNpc: false, uniqueByPlayer: false })
    .filter((x) => !x.isNpc && ((x.uid && x.uid === profile.playerUid) || (!x.uid && x.name === profile.name)));
  if (mine.length === 0) {
    ui.importMsg.style.color = "#ffe082";
    ui.importMsg.textContent = "你在当前房间还没有游玩成绩呢！先打一局再来复制战绩链接吧！";
    return;
  }
  const info = buildChallengeShareInfo(mine[0]);
  const ok = await copyTextSafe(info.copyText);
  ui.importMsg.style.color = "#8ff7c5";
  ui.importMsg.textContent = ok
    ? "已复制你的最高分同房PK链接！发给好友点开即可实时同台比拼！"
    : `复制受限，请手动复制：${info.url}`;
});

$("btn-clear-board").addEventListener("click", () => {
  clearPersonalLeaderboard(getProfile().room);
  renderLeaderboard();
  ui.importMsg.textContent = "已清空当前房间的本机缓存（点刷新可重新从云端拉取）。";
});

$("btn-share-pk").addEventListener("click", async () => {
  if (!lastRunEntry) return;
  const info = buildChallengeShareInfo(lastRunEntry);
  const ok = await copyTextSafe(info.copyText);
  ui.shareFeedback.textContent = ok
    ? "已复制同房实时榜邀战链接！好友点开就会自动进入同一个共享榜和你实时PK！"
    : `请手动复制链接：${info.url}`;
});

// 图鉴交互
$("btn-open-codex").addEventListener("click", openCodex);
$("btn-close-codex").addEventListener("click", closeCodex);
document.querySelectorAll(".codex-tab").forEach((b) => {
  b.addEventListener("click", () => {
    document.querySelectorAll(".codex-tab").forEach((x) => x.classList.remove("active"));
    b.classList.add("active");
    codexTab = b.dataset.tab;
    renderCodex();
  });
});

ui.inputName.addEventListener("change", () => {
  const v = ui.inputName.value.trim();
  if (v) saveProfile({ name: v });
});
ui.inputRoom?.addEventListener("change", () => {
  const r = normalizeRoomName(ui.inputRoom.value);
  saveProfile({ room: r });
  ui.inputRoom.value = r;
  refreshCloudBoard(true);
});

function onResize() { engine.resize(window.innerWidth, window.innerHeight); }
window.addEventListener("resize", onResize);

// ==================== 主循环 & URL 挑战参数自动接管 ====================
let lastTs = performance.now();
let acc = 0;
const STEP = 1 / 60;

function renderTitleHero(dt) {
  titleTime += dt;
  const ctx = ui.titleHero.getContext("2d");
  ctx.clearRect(0, 0, ui.titleHero.width, ui.titleHero.height);
  const moods = ["smug", "normal", "panic", "hurt"];
  drawLonggeSurvivor(ctx, {
    x: ui.titleHero.width / 2,
    y: ui.titleHero.height - 16,
    scale: 1.45,
    facing: 1,
    moving: true,
    skin: selectedSkin,
    animTime: titleTime,
    mood: moods[Math.floor(titleTime / 2.2) % moods.length],
  });
}

function loop(ts) {
  const dt = Math.min(0.05, (ts - lastTs) / 1000);
  lastTs = ts;

  if (toastTimer > 0) {
    toastTimer -= dt;
    if (toastTimer <= 0) ui.toastBar.classList.add("hidden");
  }

  if (state === "title") {
    renderTitleHero(dt);
  } else {
    if (state === "playing") {
      acc += dt;
      while (acc >= STEP) {
        engine.update(STEP);
        acc -= STEP;
      }
    }
    engine.render();
  }
  requestAnimationFrame(loop);
}

function handleIncomingUrlChallenge() {
  try {
    const search = window.location.search;
    if (!search) return;
    const params = new URLSearchParams(search);
    const urlRoom = params.get("room");
    const msgs = [];
    if (urlRoom) {
      const cleanRoom = normalizeRoomName(urlRoom);
      saveProfile({ room: cleanRoom });
      if (ui.inputRoom) ui.inputRoom.value = cleanRoom;
      msgs.push(`🌐 已自动加入好友云端共享榜房间「${cleanRoom}」！打完任意一局将自动实时同步排名！`);
    }
    if (search.includes("pk=")) {
      const incoming = parseChallengeTokens(search);
      if (incoming.length > 0) {
        const room = getProfile().room;
        incoming.forEach((en) => addEntryToLeaderboard(en, room));
        const f = incoming[0];
        const sorted = getSortedLeaderboard({ room, sortBy: "score", includeNpc: true });
        const rankIdx = sorted.findIndex((x) => x.id === f.id) + 1;
        msgs.push(`🔥 好友【${f.name}】战绩 ${f.score.toLocaleString()} 分（无尽${f.endlessCycle}轮 · ${fmtTime(f.time)}）暂列第 ${rankIdx} 名！`);
      }
    }
    if (msgs.length > 0) {
      ui.pkWelcomeBanner.textContent = msgs.join(" ");
      ui.pkWelcomeBanner.classList.remove("hidden");
    }
  } catch {}
}

window.__SURVIVOR_PRO__ = { engine, startGame, getState: () => state, refreshCloudBoard };

async function boot() {
  onResize();
  const prof = getProfile();
  ui.inputName.value = prof.name || "";
  if (ui.inputRoom) ui.inputRoom.value = prof.room || "全服公开榜";
  await assets.loadAll();
  renderSkinCards();
  handleIncomingUrlChallenge();
  drawHudPortrait(ui.hudPortrait, "normal", selectedSkin);
  setScreen("title");
  // 启动时静默预拉一次当前房间的实时云端好友榜
  refreshCloudBoard(true);
  requestAnimationFrame(loop);
}

boot();
