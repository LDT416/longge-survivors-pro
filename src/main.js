// 《卖报纸的小饿龙：无尽清算猎人 Pro》主控状态机 + 排行榜PK + 图鉴 + 全屏单指 360° 摇杆

import { assets, iconImgTag } from "./assets.js";
import { sound } from "./audio.js";
import { drawHudPortrait, drawLonggeSurvivor } from "./rig.js";
import { SurvivorEngine } from "./engine.js";
import {
  addEntryToLeaderboard,
  bankRunCoins,
  buildChallengeShareInfo,
  buildRoomInviteUrl,
  buyMetaUpgrade,
  clearPersonalLeaderboard,
  createEntryFromSummary,
  formatRelativeTime,
  getMetaState,
  getMetaUpgradeCost,
  getProfile,
  getSortedLeaderboard,
  getUnlocks,
  parseChallengeTokens,
  recordUnlock,
  refundAllMeta,
  saveProfile,
  submitEntryToCloud,
  syncRoomFromCloud,
} from "./leaderboard.js";
import {
  APP_VERSION,
  CHANGELOG,
  CHARACTER_SKINS,
  ENDINGS,
  ENDLESS_MODIFIERS,
  ITEM_COMBOS,
  META_UPGRADES,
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
  statusBadges: $("status-badges"),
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
  btnVfx: $("btn-vfx"),
  btnMute: $("btn-mute"),

  titleScreen: $("title-screen"),
  loadingScreen: $("loading-screen"),
  loadBarFill: $("load-bar-fill"),
  loadStatus: $("load-status"),
  loadPct: $("load-pct"),
  loadTip: $("load-tip"),
  titleHero: $("title-hero"),
  inputName: $("input-player-name"),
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
  boardList: $("board-list"),
  importMsg: $("import-msg"),
  chkUniquePlayer: $("chk-unique-player"),
  chkOnlyEndless: $("chk-only-endless"),
  chkShowNpc: $("chk-show-npc"),

  codexModal: $("codex-modal"),
  codexBody: $("codex-body"),
  metaModal: $("meta-modal"),
  metaGrid: $("meta-grid"),
  metaBankCoins: $("meta-bank-coins"),
  titleBankCoins: $("title-bank-coins"),
  metaBankBanner: $("meta-bank-banner"),
  changelogModal: $("changelog-modal"),
  changelogBody: $("changelog-body"),
  changelogVerBadge: $("changelog-ver-badge"),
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

let state = "loading"; // loading | title | playing | levelup | chest | npc | milestone | paused | result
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
  if (!silent) setCloudPill("syncing", "🟡 正在拉取全服实时排行榜...");
  const res = await syncRoomFromCloud();
  if (res.ok) {
    setCloudPill("online", `🟢 全服实时已同步 (${res.remoteCount}条记录 · ${fmtClock(res.syncedAt)} · 每10秒自动刷新)`);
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
    sortBy: boardSortBy,
    includeNpc: ui.chkShowNpc.checked,
    filterEndless: ui.chkOnlyEndless.checked,
    uniqueByPlayer: ui.chkUniquePlayer?.checked ?? true,
  });

  if (rows.length === 0) {
    ui.boardList.innerHTML = `<div style="padding:24px;text-align:center;color:#9ba5c2;">全服榜暂无真人记录！快开打一局抢占全服榜一吧！</div>`;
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
  } else if (codexTab === "combos") {
    const ITEM_META = {
      ebike: { icon: "item_ebike", name: "二手电瓶车" },
      superbattery: { icon: "item_superbattery", name: "超载充电宝" },
      timestop: { icon: "item_timestop", name: "时停遥控器" },
      fakepacket: { icon: "item_fakepacket", name: "假红包诱饵" },
    };
    const tipBanner = `
      <div style="margin-bottom:10px;padding:10px 12px;border:1px solid #4d5a8a;border-radius:6px;background:rgba(20,25,44,0.85);display:flex;align-items:center;gap:10px;font-size:12px;color:#d6e2ff;line-height:1.5;">
        ${iconImgTag("item_combo_box", "px-icon", "双道具融合箱")}
        <div><strong style="color:#ffe082;">融合触发法则：</strong>地图会定期刷出<strong>【双道具融合补给箱】</strong>（一次爆出 2 件不同街机道具）。只要在道具生效期间或 <strong>6.5 秒内</strong>连捡任意 2 件不同街机道具，就会自动融合成专属超级组合技！</div>
      </div>`;
    ui.codexBody.innerHTML = tipBanner + `<div class="codex-grid">${
      ITEM_COMBOS.map((c) => {
        const a = ITEM_META[c.pair[0]];
        const b = ITEM_META[c.pair[1]];
        return `
          <div class="codex-card" style="border-color:${c.color}66;">
            <div class="codex-icons-row">
              ${iconImgTag(a.icon, "px-icon", a.name)}
              <span>+</span>
              ${iconImgTag(b.icon, "px-icon", b.name)}
              <span>→</span>
              ${iconImgTag("item_combo_box", "px-icon", c.name)}
            </div>
            <div style="font-weight:900;color:${c.color};font-size:13.5px;">${c.name}</div>
            <div style="font-size:11.5px;color:#ffe082;">配方：${a.name} + ${b.name} · 持续 ${c.dur}s</div>
            <div style="font-size:11.5px;color:#cfd6eb;line-height:1.45;">${c.desc}</div>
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

// ==================== 局外永久成长【黑心天赋商店】 ====================
function refreshTitleBankCoins() {
  const m = getMetaState();
  if (ui.titleBankCoins) ui.titleBankCoins.textContent = m.bankCoins.toLocaleString();
}

function renderMetaShop() {
  const meta = getMetaState();
  refreshTitleBankCoins();
  if (ui.metaBankCoins) ui.metaBankCoins.textContent = meta.bankCoins.toLocaleString();
  if (!ui.metaGrid) return;
  ui.metaGrid.innerHTML = META_UPGRADES.map((def) => {
    const lv = meta.upgrades[def.id] || 0;
    const isMax = lv >= def.maxLv;
    const cost = getMetaUpgradeCost(def, lv);
    const canBuy = !isMax && meta.bankCoins >= cost;
    const pips = Array.from({ length: def.maxLv }, (_, idx) => `<span class="meta-pip ${idx < lv ? "on" : ""}"></span>`).join("");
    return `
      <div class="codex-card meta-card">
        <div style="display:flex;align-items:center;gap:10px;">
          ${iconImgTag(def.iconKey, "px-icon", def.name)}
          <div style="flex:1;">
            <div style="font-weight:900;color:#ffe7b8;font-size:13.5px;">${def.name} <span style="color:#7ee8ff;font-size:11.5px;">Lv.${lv}/${def.maxLv}</span></div>
            <div class="meta-pips">${pips}</div>
          </div>
        </div>
        <div style="font-size:11.5px;color:#cfd6eb;line-height:1.45;flex:1;">${def.desc}</div>
        <button class="btn-meta-buy ${isMax ? "maxed" : ""}" data-meta="${def.id}" ${!canBuy ? "disabled" : ""}>
          ${isMax ? "★ 已满级" : `升级 (-${cost} 昧心钱)`}
        </button>
      </div>`;
  }).join("");

  ui.metaGrid.querySelectorAll(".btn-meta-buy").forEach((btn) => {
    btn.addEventListener("click", () => {
      const def = META_UPGRADES.find((x) => x.id === btn.dataset.meta);
      if (!def) return;
      const res = buyMetaUpgrade(def);
      if (res.ok) {
        sound.playLevelUp();
        renderMetaShop();
      }
    });
  });
}

function openMetaShop() {
  modalOverlayOpen = "meta";
  renderMetaShop();
  ui.metaModal?.classList.remove("hidden");
}

function closeMetaShop() {
  modalOverlayOpen = null;
  ui.metaModal?.classList.add("hidden");
}

// ==================== 版本更新公告（新版本首次打开自动弹窗！） ====================
const SEEN_VERSION_KEY = "longge_pro_seen_version_v1";

function renderChangelog() {
  if (ui.changelogVerBadge) ui.changelogVerBadge.textContent = APP_VERSION;
  if (!ui.changelogBody) return;
  ui.changelogBody.innerHTML = CHANGELOG.map((entry, idx) => `
    <div class="cl-card ${idx === 0 ? "latest" : ""}">
      <div class="cl-head">
        <span class="cl-ver">${escapeHtml(entry.version)}${idx === 0 ? " · 最新" : ""}</span>
        <span class="cl-date">${escapeHtml(entry.date)}</span>
      </div>
      <div class="cl-title">${escapeHtml(entry.title)}</div>
      <ul class="cl-list">
        ${entry.items.map((it) => `<li>${escapeHtml(it)}</li>`).join("")}
      </ul>
    </div>
  `).join("");
}

function openChangelog() {
  modalOverlayOpen = "changelog";
  renderChangelog();
  ui.changelogModal?.classList.remove("hidden");
  try { localStorage.setItem(SEEN_VERSION_KEY, APP_VERSION); } catch {}
}

function closeChangelog() {
  modalOverlayOpen = null;
  ui.changelogModal?.classList.add("hidden");
  try { localStorage.setItem(SEEN_VERSION_KEY, APP_VERSION); } catch {}
}

// ==================== 引擎绑定 ====================
const engine = new SurvivorEngine(ui.canvas, {
  onHud({ player, bosses, time, stage, endlessMode, endlessCycle, endlessModifiers, activeStatuses, followersCount, weapons, passives }) {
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
    ui.stageSub.textContent = stage.id === "szust"
      ? `🎓 新分支 · ${stage.name}`
      : endlessMode
        ? `无尽宿命 Loop.${endlessCycle} · ${stage.name}`
        : `${stage.name} (目标 08:00)`;

    if (endlessModifiers && endlessModifiers.length > 0) {
      ui.endlessBadges.innerHTML = endlessModifiers.map((id) => {
        const m = ENDLESS_MODIFIERS.find((x) => x.id === id);
        return m ? `<span class="endless-badge" title="${m.desc}">${m.label}</span>` : "";
      }).join("");
    } else {
      ui.endlessBadges.innerHTML = "";
    }

    if (ui.statusBadges) {
      if (activeStatuses && activeStatuses.length > 0) {
        ui.statusBadges.innerHTML = activeStatuses
          .map((s) => `<span class="status-pill ${s.positive ? "pos" : "neg"}">${escapeHtml(s.label)}</span>`)
          .join("");
      } else {
        ui.statusBadges.innerHTML = "";
      }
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
      Object.entries(weapons).map(([k, v]) => `${k}:${v.lv}:${v.evolved ? 1 : 0}:${v.overLv || 0}`).join("|") +
      "#" +
      Object.entries(passives).map(([k, v]) => `${k}:${Math.floor(v)}`).join("|");

    if (slotHash !== lastSlotHash) {
      lastSlotHash = slotHash;
      ui.weaponsSlots.innerHTML = Object.entries(weapons).map(([k, v]) => {
        const d = WEAPONS[k];
        const ik = v.evolved ? d.evoIconKey : d.iconKey;
        const lvTxt = v.evolved ? (v.overLv > 0 ? `+${v.overLv}` : "★") : v.lv;
        return `<div class="slot-chip ${v.evolved ? "evolved" : ""}" title="${v.evolved ? d.evoName : d.name}">
          ${iconImgTag(ik, "px-icon", d.name)}
          <span class="slot-lv">${lvTxt}</span>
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
            <span>${b.name}${b.isHuaiwan ? " 【纯黑终极镇压】" : b.phase === 2 ? " 【觉醒二阶段】" : ""}</span>
            <span>${Math.max(0, Math.ceil(b.hp))} / ${b.maxHp}</span>
          </div>
          <div class="boss-track"><div class="boss-fill ${b.isHuaiwan ? "huaiwan" : ""}" style="width:${Math.max(0, (b.hp / b.maxHp) * 100)}%"></div></div>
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
    ui.npcAvatar.src = assets.getUrl(evt.avatarKey || "npc_xiaodi") || assets.getUrl("head_normal");
    ui.npcTitle.textContent = evt.title;
    ui.npcCoins.textContent = `当前持有昧心钱：${evt.coins}`;
    ui.npcQuote.textContent = evt.quote;
    const panel = ui.npcModal.querySelector(".npc-panel");
    if (panel) panel.classList.toggle("is-random-event", evt.type === "random_event");
    ui.npcOptions.innerHTML = evt.options.map((op) => `
      <button class="npc-opt-btn" data-op="${op.id}" ${op.disabled ? "disabled" : ""}>
        <div class="no-lbl">${op.label}</div>
        <div class="no-desc">${escapeHtml(op.desc).replace(/\n/g, "<br />")}</div>
      </button>
    `).join("");
    ui.npcOptions.querySelectorAll(".npc-opt-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        setScreen("playing");
        const triggeredLvlUp = engine.resolveNpcChoice(btn.dataset.op);
        if (triggeredLvlUp) setScreen("levelup");
      });
    });
    setScreen("npc");
  },

  onMilestoneChoice(_sum, cycle = 0, reason = "stage3_clear") {
    const titleEl = $("milestone-modal").querySelector(".ms-title");
    const exitBtn = $("btn-ms-exit");
    const szustBtn = $("btn-ms-szust");
    const endlessBtn = $("btn-ms-endless");
    if (reason === "szust_clear") {
      titleEl.textContent = "你竟然守住了虚构名校【深圳科技大学】——见好就收还是挑战无尽深渊？";
      exitBtn.textContent = "🎓 见好就收 · 解锁【学信网404：野鸡校长】分支结局";
      if (szustBtn) szustBtn.classList.add("hidden");
      endlessBtn.textContent = "🔥 继续杀入无尽宿命深渊 (+宝箱)";
    } else if (cycle >= 1) {
      titleEl.textContent = `踏破无尽第 ${cycle} 轮双 Boss！要收手结算还是继续迎战纯黑淮晚？`;
      exitBtn.textContent = "🚪 见好就收 · 解锁【无尽虚伪皇帝】真结局";
      if (szustBtn) szustBtn.classList.add("hidden");
      endlessBtn.textContent = `🔥 挑战无尽第 ${cycle + 1} 轮（更厚血墙 + 淮晚镇压！）`;
    } else {
      titleEl.textContent = "你击退了漫展反诈总督察——下一步往哪逃？";
      exitBtn.textContent = "🚪 见好就收 · 进入【你真的赢了吗？】结局";
      if (szustBtn) szustBtn.classList.remove("hidden");
      endlessBtn.textContent = "🔥 直接踏入无尽宿命深渊 (+宝箱)";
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
  const banked = bankRunCoins(sum);
  refreshTitleBankCoins();
  if (ui.metaBankBanner) {
    ui.metaBankBanner.innerHTML = `💰 本局自动存入黑心积蓄 <strong>+${banked.earned.toLocaleString()}</strong> 昧心钱（当前总积蓄：<strong>${banked.bankCoins.toLocaleString()}</strong>）· 返回标题点【黑心天赋商店】永久变强！`;
  }
  ui.shareFeedback.textContent = "";
  if (ui.cloudSubmitStatus) {
    ui.cloudSubmitStatus.style.color = "#ffe082";
    ui.cloudSubmitStatus.textContent = "🟡 正在自动同步成绩至全服实时排行榜...";
    submitEntryToCloud(entry).then((res) => {
      if (!ui.cloudSubmitStatus) return;
      if (res.ok) {
        const sorted = getSortedLeaderboard({ sortBy: "score", includeNpc: false, uniqueByPlayer: true });
        const pos = sorted.findIndex((x) => (x.uid && x.uid === entry.uid) || x.id === entry.id) + 1;
        ui.cloudSubmitStatus.style.color = "#8ff7c5";
        ui.cloudSubmitStatus.textContent = `🟢 已实时同步至全服排行榜！你在真人玩家中暂列第 ${pos || 1} 名（共 ${sorted.length} 位玩家上榜）`;
      } else {
        ui.cloudSubmitStatus.style.color = "#ff99a4";
        ui.cloudSubmitStatus.textContent = "⚪ 本局成绩已存本机；云端暂时不可达，稍后可点刷新重试！";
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
  if (nm) saveProfile({ name: nm });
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
  if (state === "loading") return;
  if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) {
    if (document.activeElement?.tagName !== "INPUT") e.preventDefault();
  }
  if (modalOverlayOpen) {
    if (e.code === "Escape") { closeLeaderboard(); closeCodex(); closeMetaShop(); closeChangelog(); }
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
$("btn-ms-exit").addEventListener("click", () => engine.chooseMilestoneDecision("exit"));
$("btn-ms-szust")?.addEventListener("click", () => {
  engine.chooseMilestoneDecision("szust");
  setScreen("playing");
});
$("btn-ms-endless").addEventListener("click", () => {
  engine.chooseMilestoneDecision("endless");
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
ui.btnVfx?.addEventListener("click", () => {
  const ultraClear = engine.toggleClearVfx();
  ui.btnVfx.style.borderColor = ultraClear ? "#5ef2a8" : "";
  ui.btnVfx.title = ultraClear ? "当前：超清透视野(点击切回标准)" : "当前：标准清透视野(点击切超清透)";
  showToast(ultraClear ? "👁 已开启【超清透弹幕视野】" : "👁 已切换回【标准清透视野】", "所有玩家技能进一步透明化，躲避 Sakura/波兰与漫展弹幕更轻松！", 2.4);
});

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
  await refreshCloudBoard(false);
});

$("btn-copy-room-link")?.addEventListener("click", async () => {
  const inviteUrl = buildRoomInviteUrl();
  const text = `【卖报纸的小饿龙Pro】快来全服实时排行榜和我比拼谁活得更久、分数更高！\n👉 点开链接直接开玩：${inviteUrl}`;
  const ok = await copyTextSafe(text);
  ui.importMsg.style.color = "#8ff7c5";
  ui.importMsg.textContent = ok
    ? "已复制游戏链接！发给好友点开即玩，打完自动上同一个全服实时榜！"
    : `复制受限，请手动复制链接：${inviteUrl}`;
});

$("btn-copy-best-pk").addEventListener("click", async () => {
  const profile = getProfile();
  const mine = getSortedLeaderboard({ sortBy: "score", includeNpc: false, uniqueByPlayer: false })
    .filter((x) => !x.isNpc && ((x.uid && x.uid === profile.playerUid) || (!x.uid && x.name === profile.name)));
  if (mine.length === 0) {
    ui.importMsg.style.color = "#ffe082";
    ui.importMsg.textContent = "你还没有自己的游玩成绩呢！先打一局再来复制战绩链接吧！";
    return;
  }
  const info = buildChallengeShareInfo(mine[0]);
  const ok = await copyTextSafe(info.copyText);
  ui.importMsg.style.color = "#8ff7c5";
  ui.importMsg.textContent = ok
    ? "已复制你的全服最高战绩炫耀文案！快发到群里叫好友来挑战吧！"
    : `复制受限，请手动复制：${info.url}`;
});

$("btn-clear-board").addEventListener("click", () => {
  clearPersonalLeaderboard();
  renderLeaderboard();
  ui.importMsg.textContent = "已清空本机缓存（点立即刷新可重新从云端拉取全服榜）。";
});

$("btn-share-pk").addEventListener("click", async () => {
  if (!lastRunEntry) return;
  const info = buildChallengeShareInfo(lastRunEntry);
  const ok = await copyTextSafe(info.copyText);
  ui.shareFeedback.textContent = ok
    ? "已复制战绩炫耀文案与游戏链接！发给好友一起冲全服实时榜吧！"
    : `请手动复制链接：${info.url}`;
});

// 局外永久成长【黑心天赋商店】交互
$("btn-open-meta")?.addEventListener("click", openMetaShop);
$("btn-close-meta")?.addEventListener("click", closeMetaShop);
$("btn-meta-refund")?.addEventListener("click", () => {
  const res = refundAllMeta();
  sound.playGem();
  renderMetaShop();
  if (res.refunded > 0) showToast("↺ 免费洗点成功！", `已全额退还 ${res.refunded.toLocaleString()} 昧心钱，可重新分配天赋！`, 2.8);
});

// 更新公告弹窗交互
$("btn-open-changelog")?.addEventListener("click", openChangelog);
$("btn-close-changelog")?.addEventListener("click", closeChangelog);
$("btn-ok-changelog")?.addEventListener("click", closeChangelog);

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

  if (state === "loading") {
    requestAnimationFrame(loop);
    return;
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
    if (!search || !search.includes("pk=")) return;
    const incoming = parseChallengeTokens(search);
    if (incoming.length > 0) {
      incoming.forEach((en) => addEntryToLeaderboard(en));
      const f = incoming[0];
      const sorted = getSortedLeaderboard({ sortBy: "score", includeNpc: true });
      const rankIdx = sorted.findIndex((x) => x.id === f.id) + 1;
      ui.pkWelcomeBanner.textContent = `🔥 好友【${f.name}】向你发起全服榜挑战！积分 ${f.score.toLocaleString()}（无尽${f.endlessCycle}轮 · ${fmtTime(f.time)}），暂列第 ${rankIdx} 名！`;
      ui.pkWelcomeBanner.classList.remove("hidden");
    }
  } catch {}
}

window.__SURVIVOR_PRO__ = { engine, startGame, getState: () => state, refreshCloudBoard };

const LOADING_TIPS = [
  "小饿龙正在换上水手服练习夹子音：“我是女孩子哦~”",
  "警告：地图上的「龙小弟」里可能藏着伪装的女 Boss【景三】！",
  "秦川微笑着说“龙哥，我不会伤害你的”——别信，他黑化后的【淮晚】会把你按在地上打！",
  "学信网正在核查龙哥编造的虚构名校【深圳科技大学】……返回 404 Not Found！",
  "已启用吸血鬼幸存者级性能优化：溢出弹数转高额伤害 + 极细不晃眼环刃特效！",
  "小贴士：后期机制怪与血墙越堆越猛，可点右上角 👁 按钮切超极简视野！",
];

async function boot() {
  onResize();
  const prof = getProfile();
  ui.inputName.value = prof.name || "";

  let tipIdx = 0;
  const tipTimer = setInterval(() => {
    tipIdx = (tipIdx + 1) % LOADING_TIPS.length;
    if (ui.loadTip) ui.loadTip.textContent = LOADING_TIPS[tipIdx];
  }, 1350);

  const startMs = performance.now();
  await assets.loadAll((done, total) => {
    const pct = total > 0 ? Math.round((done / total) * 100) : 100;
    if (ui.loadBarFill) ui.loadBarFill.style.width = `${pct}%`;
    if (ui.loadPct) ui.loadPct.textContent = `${pct}% (${done} / ${total})`;
    if (ui.loadStatus) {
      ui.loadStatus.textContent =
        pct < 35 ? "正在加载全套 16-bit 像素角色与无缝地砖..." :
        pct < 75 ? "正在加载 16 大超武图标与漫展弹幕精灵..." :
        pct < 100 ? "正在装填多结局像素 CG 与全服云端榜..." :
        "✨ 全城清算资源 100% 就绪！";
    }
  });

  clearInterval(tipTimer);

  // 所有核心 UI 在遮罩撤下前全部就位，杜绝空图闪烁！
  renderSkinCards();
  refreshTitleBankCoins();
  renderChangelog();
  handleIncomingUrlChallenge();
  drawHudPortrait(ui.hudPortrait, "normal", selectedSkin);
  renderTitleHero(0.016);
  refreshCloudBoard(true);

  // 若本地/缓存加载极快，保底展示 ~380ms 加载完成状态避免生硬闪屏
  const elapsed = performance.now() - startMs;
  if (elapsed < 380) {
    await new Promise((r) => setTimeout(r, 380 - elapsed));
  }

  setScreen("title");
  if (ui.loadingScreen) {
    ui.loadingScreen.classList.add("fade-out");
    setTimeout(() => ui.loadingScreen?.classList.add("hidden"), 400);
  }
  // 每次线上发布新版本后，玩家首次打开自动弹出【版本更新公告】告诉大家更新了啥！
  let seenVer = "";
  try { seenVer = localStorage.getItem(SEEN_VERSION_KEY) || ""; } catch {}
  if (seenVer !== APP_VERSION) {
    setTimeout(() => {
      if (state === "title" && !modalOverlayOpen) openChangelog();
    }, 450);
  }
  requestAnimationFrame(loop);
}

boot();
