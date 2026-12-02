// Pro 版全量像素资产统一加载器（彻底告别 Emoji，全图标真像素 PNG/WebP！）

export const MANIFEST = {
  // 主角骨骼部件（原版高精度流畅跑动骨骼）
  head_normal: "./assets/longge/head_normal.png",
  torso: "./assets/longge/torso.png",
  scarf_tail: "./assets/longge/scarf_tail.png",
  arm_upper_near: "./assets/longge/arm_upper_near.png",
  arm_lower_near: "./assets/longge/arm_lower_near.png",
  hand_near: "./assets/longge/hand_near.png",
  leg_thigh_near: "./assets/longge/leg_thigh_near.png",
  leg_shin_shoe_near: "./assets/longge/leg_shin_shoe_near.png",
  arm_upper_far: "./assets/longge/arm_upper_far.png",
  arm_lower_far: "./assets/longge/arm_lower_far.png",
  hand_far: "./assets/longge/hand_far.png",
  leg_thigh_far: "./assets/longge/leg_thigh_far.png",
  leg_shin_shoe_far: "./assets/longge/leg_shin_shoe_far.png",

  // 新绘高精度头像差分 & 4大可选皮肤全身立绘
  head_smug: "./assets/sprites/longge_head_smug.png",
  head_panic: "./assets/sprites/longge_head_panic.png",
  head_hurt: "./assets/sprites/longge_head_hurt.png",
  head_defeated: "./assets/sprites/longge_head_defeated.png",
  skin_default: "./assets/sprites/skin_default.png",
  skin_emperor: "./assets/sprites/skin_emperor.png",
  skin_lotus: "./assets/sprites/skin_lotus.png",
  skin_beggar: "./assets/sprites/skin_beggar.png",
  skin_sailor: "./assets/sprites/skin_sailor.png",

  // 年轻化敌群 + 龙小弟 NPC + 4大后期机制怪
  enemy_colleague_m: "./assets/sprites/enemy_colleague_m.png",
  enemy_colleague_f: "./assets/sprites/enemy_colleague_f.png",
  enemy_classmate: "./assets/sprites/enemy_classmate.png",
  npc_xiaodi: "./assets/sprites/npc_xiaodi.png",
  enemy_creditor: "./assets/sprites/enemy_creditor.png",
  enemy_exfriend: "./assets/sprites/enemy_exfriend.png",
  enemy_bestie: "./assets/sprites/enemy_bestie.png",
  enemy_guard: "./assets/sprites/enemy_guard.png",
  enemy_group_duo: "./assets/sprites/enemy_group_duo.png",
  enemy_cos_photog: "./assets/sprites/enemy_cos_photog.png",
  enemy_cos_coser: "./assets/sprites/enemy_cos_coser.png",
  enemy_cos_vendor: "./assets/sprites/enemy_cos_vendor.png",
  enemy_mech_reflector: "./assets/sprites/enemy_mech_reflector.png",
  enemy_mech_vampire: "./assets/sprites/enemy_mech_vampire.png",
  enemy_mech_splitter: "./assets/sprites/enemy_mech_splitter.png",
  enemy_mech_warden: "./assets/sprites/enemy_mech_warden.png",

  // 清爽防遮挡重绘像素技能特效贴图
  vfx_paper_clean: "./assets/sprites/vfx_paper_clean.png",
  vfx_block_clean: "./assets/sprites/vfx_block_clean.png",
  vfx_pie_ring: "./assets/sprites/vfx_pie_ring.png",
  vfx_domain_ring: "./assets/sprites/vfx_domain_ring.png",

  // 全量 Boss 精灵（含景三、秦川/淮晚、深科大404打假巡查官！）
  boss1_p1: "./assets/sprites/boss1_p1.png",
  boss1_p2: "./assets/sprites/boss1_p2.png",
  boss2_p1: "./assets/sprites/boss2_p1.png",
  boss2_p2: "./assets/sprites/boss2_p2.png",
  boss3_p1: "./assets/sprites/boss3_p1.png",
  boss3_p2: "./assets/sprites/boss3_p2.png",
  boss4_shadow: "./assets/sprites/boss4_shadow.png",
  boss5_scale: "./assets/sprites/boss5_scale.png",
  boss_jingsan_p1: "./assets/sprites/boss_jingsan_p1.png",
  boss_jingsan_p2: "./assets/sprites/boss_jingsan_p2.png",
  boss_qinchuan_p1: "./assets/sprites/boss_qinchuan_p1.png",
  boss_huaiwan_p2: "./assets/sprites/boss_huaiwan_p2.png",
  boss_szust_dean: "./assets/sprites/boss_szust_dean.png",
  boss_hongxia_p1: "./assets/sprites/boss_hongxia_p1.png",
  boss_hongxia_p2: "./assets/sprites/boss_hongxia_p2.png",
  evt_academic_expose: "./assets/sprites/evt_academic_expose.png",
  evt_rant_post: "./assets/sprites/evt_rant_post.png",
  item_ebike: "./assets/sprites/item_ebike.png",
  item_superbattery: "./assets/sprites/item_superbattery.png",
  item_timestop: "./assets/sprites/item_timestop.png",
  item_fakepacket: "./assets/sprites/item_fakepacket.png",
  item_combo_box: "./assets/sprites/item_combo_box.png",
  enemy_meme_naiwa: "./assets/sprites/enemy_meme_naiwa.png",
  enemy_meme_mjspider: "./assets/sprites/enemy_meme_mjspider.png",
  enemy_meme_thanos: "./assets/sprites/enemy_meme_thanos.png",

  // 城市街景障碍物、可击破物件 & 地图奇遇祭坛
  prop_newsstand: "./assets/sprites/prop_newsstand.png",
  prop_lamp: "./assets/sprites/prop_lamp.png",
  prop_vending: "./assets/sprites/prop_vending.png",
  prop_barricade: "./assets/sprites/prop_barricade.png",
  relic_szust_booth: "./assets/sprites/relic_szust_booth.png",
  relic_cos_spotlight: "./assets/sprites/relic_cos_spotlight.png",

  // 5 套无缝地面地砖（含深圳科技大学404虚构校区）
  tile_office: "./assets/tiles/tile_stage1_office.webp",
  tile_campus: "./assets/tiles/tile_stage2_campus.webp",
  tile_alley: "./assets/tiles/tile_stage3_alley.webp",
  tile_tower: "./assets/tiles/tile_stage4_bloodtower.webp",
  tile_szust: "./assets/tiles/tile_stage5_szust.webp",

  // 4 张多结局大 CG
  cg_death_wheel: "./assets/bg/cg_death_wheel.webp",
  cg_death_island: "./assets/bg/cg_death_island.webp",
  cg_win_siren: "./assets/bg/cg_win_siren.webp",
  cg_win_betrayal: "./assets/bg/cg_win_betrayal.webp",

  // 12 主动武器真像素图标
  w_blade: "./assets/icons/w_blade.png",
  w_paper: "./assets/icons/w_paper.png",
  w_phone: "./assets/icons/w_phone.png",
  w_pie: "./assets/icons/w_pie.png",
  w_check: "./assets/icons/w_check.png",
  w_vow: "./assets/icons/w_vow.png",
  w_qqdomain: "./assets/icons/w_qqdomain.png",
  w_blockwall: "./assets/icons/w_blockwall.png",
  w_giftbox: "./assets/icons/w_giftbox.png",
  w_essay: "./assets/icons/w_essay.png",
  w_backstab: "./assets/icons/w_backstab.png",
  w_megaphone: "./assets/icons/w_megaphone.png",
  w_coswig: "./assets/icons/w_coswig.png",
  w_flashcam: "./assets/icons/w_flashcam.png",
  w_ticket: "./assets/icons/w_ticket.png",
  w_reportbeam: "./assets/icons/w_reportbeam.png",
  w_diploma: "./assets/icons/w_diploma.png",
  w_voicechanger: "./assets/icons/w_voicechanger.png",

  // 18 被动神器真像素图标
  p_skin: "./assets/icons/p_skin.png",
  p_mouth: "./assets/icons/p_mouth.png",
  p_keyboard: "./assets/icons/p_keyboard.png",
  p_oven: "./assets/icons/p_oven.png",
  p_heart: "./assets/icons/p_heart.png",
  p_shoes: "./assets/icons/p_shoes.png",
  p_badge: "./assets/icons/p_badge.png",
  p_sunglass: "./assets/icons/p_sunglass.png",
  p_glove: "./assets/icons/p_glove.png",
  p_mask: "./assets/icons/p_mask.png",
  p_cloak: "./assets/icons/p_cloak.png",
  p_handbook: "./assets/icons/p_handbook.png",
  p_filter: "./assets/icons/p_filter.png",
  p_powerbank: "./assets/icons/p_powerbank.png",
  p_itabag: "./assets/icons/p_itabag.png",
  p_hypocrisy: "./assets/icons/p_hypocrisy.png",
  p_brochure: "./assets/icons/p_brochure.png",
  p_voicechip: "./assets/icons/p_voicechip.png",

  // 18 超武进化真像素图标
  e_blade: "./assets/icons/e_blade.png",
  e_paper: "./assets/icons/e_paper.png",
  e_phone: "./assets/icons/e_phone.png",
  e_pie: "./assets/icons/e_pie.png",
  e_check: "./assets/icons/e_check.png",
  e_vow: "./assets/icons/e_vow.png",
  e_qqdomain: "./assets/icons/e_qqdomain.png",
  e_blockwall: "./assets/icons/e_blockwall.png",
  e_giftbox: "./assets/icons/e_giftbox.png",
  e_essay: "./assets/icons/e_essay.png",
  e_backstab: "./assets/icons/e_backstab.png",
  e_megaphone: "./assets/icons/e_megaphone.png",
  e_coswig: "./assets/icons/e_coswig.png",
  e_flashcam: "./assets/icons/e_flashcam.png",
  e_ticket: "./assets/icons/e_ticket.png",
  e_reportbeam: "./assets/icons/e_reportbeam.png",
  e_diploma: "./assets/icons/e_diploma.png",
  e_voicechanger: "./assets/icons/e_voicechanger.png",

  // 高辨识度发光像素敌方弹幕精灵
  proj_sakura: "./assets/icons/proj_sakura.png",
  proj_flash: "./assets/icons/proj_flash.png",
  proj_star: "./assets/icons/proj_star.png",
  proj_alert: "./assets/icons/proj_alert.png",
  proj_dark: "./assets/icons/proj_dark.png",
  proj_mirror: "./assets/icons/proj_mirror.png",

  // 掉落物、街头补给 & 排行榜徽章
  drop_cash_green: "./assets/icons/drop_cash_green.png",
  drop_cash_gold: "./assets/icons/drop_cash_gold.png",
  drop_cash_red: "./assets/icons/drop_cash_red.png",
  drop_chest: "./assets/icons/drop_chest.png",
  item_coffee: "./assets/icons/item_coffee.png",
  item_magnet: "./assets/icons/item_magnet.png",
  item_bomb: "./assets/icons/item_bomb.png",
  item_snack: "./assets/icons/item_snack.png",
  rank_gold: "./assets/icons/rank_gold.png",
  rank_silver: "./assets/icons/rank_silver.png",
  rank_bronze: "./assets/icons/rank_bronze.png",
  icon_dossier: "./assets/icons/icon_dossier.png",
};

class AssetBank {
  constructor() {
    this.images = {};
    this.patterns = {};
    this.loaded = false;
  }

  async loadAll(onProgress) {
    const entries = Object.entries(MANIFEST);
    const total = entries.length;
    let done = 0;
    onProgress?.(0, total);
    await Promise.all(
      entries.map(
        ([k, src]) =>
          new Promise((resolve) => {
            let settled = false;
            const finish = (imgObj) => {
              if (settled) return;
              settled = true;
              clearTimeout(timer);
              this.images[k] = imgObj;
              done++;
              onProgress?.(done, total);
              resolve();
            };
            const timer = setTimeout(() => finish(null), 9000);
            const img = new Image();
            img.onload = () => finish(img);
            img.onerror = () => finish(null);
            img.src = src + "?v=7";
          })
      )
    );
    this.loaded = true;
    return this.images;
  }

  get(k) {
    return this.images[k] || null;
  }

  getUrl(k) {
    return MANIFEST[k] || "";
  }

  getTilePattern(ctx, tileKey) {
    if (this.patterns[tileKey]) return this.patterns[tileKey];
    const img = this.get(tileKey);
    if (!img) return null;
    // 把高分辨率 tile 缩放到适中像素地砖大小（256x256）以保持 16-bit 清晰颗粒与高帧率
    const off = document.createElement("canvas");
    off.width = 256;
    off.height = 256;
    const octx = off.getContext("2d");
    octx.imageSmoothingEnabled = false;
    octx.drawImage(img, 0, 0, 256, 256);
    const pat = ctx.createPattern(off, "repeat");
    this.patterns[tileKey] = pat;
    return pat;
  }
}

export const assets = new AssetBank();

export function iconImgTag(iconKey, cls = "px-icon", alt = "") {
  const img = assets.get(iconKey);
  if (!img) return `<span class="px-fallback">${alt ? alt.slice(0, 1) : "★"}</span>`;
  return `<img class="${cls}" src="${img.src}" alt="${alt}" loading="lazy" />`;
}
