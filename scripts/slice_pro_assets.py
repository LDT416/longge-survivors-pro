"""
Slice & optimize all Codex-generated 2x2 character/boss/prop sheets, 4x4 weapon/passive/evo/badge icon sheets,
4 seamless ground tiles, and 4 ending CGs into assets/sprites/, assets/icons/, assets/tiles/, assets/bg/.
Safe to run incrementally as each art batch finishes!
"""
import os
from collections import deque
import numpy as np
from PIL import Image, ImageDraw

ROOT = r"d:\Gemini\longge-survivors-pro"
RAW_DIR = os.path.join(ROOT, "assets", "raw_gpt")
SPR_DIR = os.path.join(ROOT, "assets", "sprites")
ICON_DIR = os.path.join(ROOT, "assets", "icons")
TILE_DIR = os.path.join(ROOT, "assets", "tiles")
BG_DIR = os.path.join(ROOT, "assets", "bg")
for d in (SPR_DIR, ICON_DIR, TILE_DIR, BG_DIR):
    os.makedirs(d, exist_ok=True)


def remove_white_bg_flood(img: Image.Image, thresh: int = 232) -> Image.Image:
    rgba = img.convert("RGBA")
    arr = np.array(rgba, dtype=np.uint8)
    h, w, _ = arr.shape
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

    maxc = np.maximum(np.maximum(r, g), b)
    minc = np.minimum(np.minimum(r, g), b)
    is_near_white = (minc >= thresh) & ((maxc - minc) <= 26)

    visited = np.zeros((h, w), dtype=bool)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if is_near_white[y, x] and not visited[y, x]:
                visited[y, x] = True
                q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if is_near_white[y, x] and not visited[y, x]:
                visited[y, x] = True
                q.append((y, x))

    while q:
        cy, cx = q.popleft()
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            ny, nx = cy + dy, cx + dx
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and is_near_white[ny, nx]:
                visited[ny, nx] = True
                q.append((ny, nx))

    bg_mask = visited.copy()
    for _ in range(2):
        dil = bg_mask.copy()
        dil[1:, :] |= bg_mask[:-1, :]
        dil[:-1, :] |= bg_mask[1:, :]
        dil[:, 1:] |= bg_mask[:, :-1]
        dil[:, :-1] |= bg_mask[:, 1:]
        halo = dil & (~bg_mask) & (minc >= 192) & ((maxc - minc) <= 32)
        bg_mask |= halo

    arr[bg_mask, 3] = 0
    return Image.fromarray(arr, "RGBA")


def keep_main_components(img: Image.Image, min_ratio: float = 0.006) -> Image.Image:
    arr = np.array(img)
    alpha = arr[:, :, 3] > 128
    h, w = alpha.shape
    visited = np.zeros((h, w), dtype=bool)
    comps = []
    for y in range(h):
        for x in range(w):
            if alpha[y, x] and not visited[y, x]:
                q = deque([(y, x)])
                visited[y, x] = True
                pts = []
                while q:
                    cy, cx = q.popleft()
                    pts.append((cy, cx))
                    for dy in (-1, 0, 1):
                        for dx in (-1, 0, 1):
                            if dy == 0 and dx == 0:
                                continue
                            ny, nx = cy + dy, cx + dx
                            if 0 <= ny < h and 0 <= nx < w and alpha[ny, nx] and not visited[ny, nx]:
                                visited[ny, nx] = True
                                q.append((ny, nx))
                comps.append(pts)
    if not comps:
        return img
    largest = max(len(c) for c in comps)
    min_px = max(10, int(largest * min_ratio))
    for pts in comps:
        if len(pts) < min_px:
            for cy, cx in pts:
                arr[cy, cx, 3] = 0
    return Image.fromarray(arr, "RGBA")


def resize_max_dim(im: Image.Image, max_dim: int) -> Image.Image:
    w, h = im.size
    if max(w, h) > max_dim:
        s = max_dim / max(w, h)
        return im.resize((max(1, int(round(w * s))), max(1, int(round(h * s)))), Image.Resampling.NEAREST)
    return im


SHEETS_2X2 = [
    ("sheet_longge_heads_pro.png", ["longge_head_smug.png", "longge_head_panic.png", "longge_head_hurt.png", "longge_head_defeated.png"]),
    ("sheet_longge_skins.png", ["skin_default.png", "skin_emperor.png", "skin_lotus.png", "skin_beggar.png"]),
    ("sheet_enemies_young1.png", ["enemy_colleague_m.png", "enemy_colleague_f.png", "enemy_classmate.png", "npc_xiaodi.png"]),
    ("sheet_enemies_young2.png", ["enemy_creditor.png", "enemy_exfriend.png", "enemy_bestie.png", "enemy_guard.png"]),
    ("sheet_enemies_cos_group.png", ["enemy_group_duo.png", "enemy_cos_photog.png", "enemy_cos_coser.png", "enemy_cos_vendor.png"]),
    ("sheet_bosses_pro1.png", ["boss1_p1.png", "boss1_p2.png", "boss2_p1.png", "boss2_p2.png"]),
    ("sheet_bosses_pro2.png", ["boss3_p1.png", "boss3_p2.png", "boss4_shadow.png", "boss5_scale.png"]),
    ("sheet_props_city.png", ["prop_newsstand.png", "prop_lamp.png", "prop_vending.png", "prop_barricade.png"]),
    ("sheet_vfx_clean.png", ["vfx_paper_clean.png", "vfx_block_clean.png", "vfx_pie_ring.png", "vfx_domain_ring.png"]),
    ("sheet_sailor_jingsan_szust.png", ["skin_sailor.png", "boss_jingsan_p1.png", "boss_jingsan_p2.png", "boss_szust_dean.png"]),
    ("sheet_qinchuan_huaiwan_relics.png", ["boss_qinchuan_p1.png", "boss_huaiwan_p2.png", "relic_szust_booth.png", "relic_cos_spotlight.png"]),
    ("sheet_enemies_mechanics.png", ["enemy_mech_reflector.png", "enemy_mech_vampire.png", "enemy_mech_splitter.png", "enemy_mech_warden.png"]),
    ("sheet_boss_hongxia_events.png", ["boss_hongxia_p1.png", "boss_hongxia_p2.png", "evt_academic_expose.png", "evt_rant_post.png"]),
    ("sheet_items_ebike.png", ["item_ebike.png", "item_superbattery.png", "item_timestop.png", "item_fakepacket.png"]),
    ("sheet_memes_and_combo.png", ["enemy_meme_naiwa.png", "enemy_meme_mjspider.png", "enemy_meme_thanos.png", "item_combo_box.png"]),
]

SHEETS_2X2_ICONS = [
    ("sheet_icons_new_weapons.png", ["w_diploma.png", "e_diploma.png", "w_voicechanger.png", "e_voicechanger.png"]),
    ("sheet_icons_new_passives_proj.png", ["p_brochure.png", "p_voicechip.png", "proj_dark.png", "proj_mirror.png"]),
]

HOLLOW_VFX_NAMES = {"vfx_pie_ring.png", "vfx_domain_ring.png"}
FLIP_H_NAMES = {"enemy_group_duo.png"}

SHEETS_4X4_ICONS = [
    (
        "sheet_icons_active12.png",
        [
            "w_blade.png", "w_paper.png", "w_phone.png", "w_pie.png",
            "w_check.png", "w_vow.png", "w_qqdomain.png", "w_blockwall.png",
            "w_giftbox.png", "w_essay.png", "w_backstab.png", "w_megaphone.png",
            "drop_cash_green.png", "drop_cash_gold.png", "drop_cash_red.png", "drop_chest.png",
        ],
    ),
    (
        "sheet_icons_passive12.png",
        [
            "p_skin.png", "p_mouth.png", "p_keyboard.png", "p_oven.png",
            "p_heart.png", "p_shoes.png", "p_badge.png", "p_sunglass.png",
            "p_glove.png", "p_mask.png", "p_cloak.png", "p_handbook.png",
            "item_coffee.png", "item_magnet.png", "item_bomb.png", "item_snack.png",
        ],
    ),
    (
        "sheet_icons_evo12.png",
        [
            "e_blade.png", "e_paper.png", "e_phone.png", "e_pie.png",
            "e_check.png", "e_vow.png", "e_qqdomain.png", "e_blockwall.png",
            "e_giftbox.png", "e_essay.png", "e_backstab.png", "e_megaphone.png",
            "rank_gold.png", "rank_silver.png", "rank_bronze.png", "icon_dossier.png",
        ],
    ),
    (
        "sheet_icons_pro_ext.png",
        [
            "w_coswig.png", "w_flashcam.png", "w_ticket.png", "w_reportbeam.png",
            "p_filter.png", "p_powerbank.png", "p_itabag.png", "p_hypocrisy.png",
            "e_coswig.png", "e_flashcam.png", "e_ticket.png", "e_reportbeam.png",
            "proj_sakura.png", "proj_flash.png", "proj_star.png", "proj_alert.png",
        ],
    ),
]

TILES = ["tile_stage1_office.png", "tile_stage2_campus.png", "tile_stage3_alley.png", "tile_stage4_bloodtower.png", "tile_stage5_szust.png"]
CGS = ["cg_death_wheel.png", "cg_death_island.png", "cg_win_siren.png", "cg_win_betrayal.png"]
SINGLE_SPRITES = [
    ("single_meme_mjspider.png", "enemy_meme_mjspider.png"),
]


def slice_grid(sheet_path: str, names: list[str], cols: int, rows: int, out_dir: str, max_dim: int):
    im = Image.open(sheet_path).convert("RGBA")
    w, h = im.size
    cw, ch = w // cols, h // rows
    items = []
    for idx, name in enumerate(names):
        r, c = divmod(idx, cols)
        box = (c * cw, r * ch, (c + 1) * cw, (r + 1) * ch)
        cell = im.crop(box)
        clean = remove_white_bg_flood(cell, thresh=228)
        if name in HOLLOW_VFX_NAMES:
            # Make enclosed interior pure-white regions fully transparent so ground rings NEVER block vision!
            arr = np.array(clean, dtype=np.uint8)
            r_, g_, b_ = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
            maxc = np.maximum(np.maximum(r_, g_), b_)
            minc = np.minimum(np.minimum(r_, g_), b_)
            inner_white = (minc >= 232) & ((maxc - minc) <= 24)
            arr[inner_white, 3] = 0
            clean = Image.fromarray(arr, "RGBA")
        clean = keep_main_components(clean, min_ratio=0.005)
        bbox = clean.getbbox()
        if not bbox:
            raise RuntimeError(f"Empty cell {name} in {sheet_path}")
        trimmed = resize_max_dim(clean.crop(bbox), max_dim)
        if name in FLIP_H_NAMES:
            trimmed = trimmed.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        # Pad square icons slightly for crisp alignment
        if out_dir == ICON_DIR:
            side = max(trimmed.width, trimmed.height)
            sq = Image.new("RGBA", (side, side), (0, 0, 0, 0))
            sq.alpha_composite(trimmed, ((side - trimmed.width) // 2, (side - trimmed.height) // 2))
            trimmed = sq
        out_p = os.path.join(out_dir, name)
        trimmed.save(out_p, format="PNG", optimize=True, compress_level=9)
        items.append((name, trimmed))
        print(f"  [OK] {name:24s} -> {trimmed.size}")
    return items


def build_qa_sheet(items: list[tuple[str, Image.Image]], out_path: str, cols: int = 8):
    if not items:
        return
    cw, ch = 160, 145
    rows = (len(items) + cols - 1) // cols
    qa = Image.new("RGBA", (cols * cw, rows * ch), (24, 26, 36, 255))
    px = qa.load()
    for y in range(qa.height):
        for x in range(qa.width):
            if ((x // 16) + (y // 16)) % 2 == 0:
                px[x, y] = (34, 37, 50, 255)
    draw = ImageDraw.Draw(qa)
    for idx, (name, spr) in enumerate(items):
        r, c = divmod(idx, cols)
        x0, y0 = c * cw, r * ch
        draw.rectangle([x0 + 1, y0 + 1, x0 + cw - 2, y0 + ch - 2], outline=(68, 76, 102, 255))
        th = spr.copy()
        th.thumbnail((cw - 20, ch - 34), Image.Resampling.NEAREST)
        qa.alpha_composite(th, (x0 + (cw - th.width) // 2, y0 + 6 + (ch - 34 - th.height) // 2))
        draw.text((x0 + 6, y0 + ch - 22), name.replace(".png", "")[:19], fill=(242, 224, 170, 255))
    qa.save(out_path)
    print(f"Saved QA contact sheet: {out_path}")


def main():
    all_qa = []
    for fname, names in SHEETS_2X2:
        p = os.path.join(RAW_DIR, fname)
        if os.path.exists(p):
            print(f"[Slice 2x2] {fname}")
            all_qa.extend(slice_grid(p, names, 2, 2, SPR_DIR, max_dim=220))

    for fname, out_name in SINGLE_SPRITES:
        p = os.path.join(RAW_DIR, fname)
        if os.path.exists(p):
            print(f"[Slice 1x1 Override] {fname}")
            all_qa.extend(slice_grid(p, [out_name], 1, 1, SPR_DIR, max_dim=220))

    for fname, names in SHEETS_4X4_ICONS:
        p = os.path.join(RAW_DIR, fname)
        if os.path.exists(p):
            print(f"[Slice 4x4] {fname}")
            all_qa.extend(slice_grid(p, names, 4, 4, ICON_DIR, max_dim=72))

    for fname, names in SHEETS_2X2_ICONS:
        p = os.path.join(RAW_DIR, fname)
        if os.path.exists(p):
            print(f"[Slice 2x2 Icons] {fname}")
            all_qa.extend(slice_grid(p, names, 2, 2, ICON_DIR, max_dim=72))

    for tname in TILES:
        p = os.path.join(RAW_DIR, tname)
        if os.path.exists(p):
            im = Image.open(p).convert("RGB").resize((512, 512), Image.Resampling.NEAREST)
            dst = os.path.join(TILE_DIR, tname.replace(".png", ".webp"))
            im.save(dst, format="WEBP", quality=88, method=6)
            print(f"  [TILE WebP] {tname} -> {os.path.getsize(dst)//1024} KB")

    for cname in CGS:
        p = os.path.join(RAW_DIR, cname)
        if os.path.exists(p):
            im = Image.open(p).convert("RGB").resize((1152, 768), Image.Resampling.NEAREST)
            dst = os.path.join(BG_DIR, cname.replace(".png", ".webp"))
            im.save(dst, format="WEBP", quality=86, method=6)
            print(f"  [CG WebP] {cname} -> {os.path.getsize(dst)//1024} KB")

    build_qa_sheet(all_qa, os.path.join(ROOT, "assets", "_qa_all_pro.png"), cols=8)


if __name__ == "__main__":
    main()
