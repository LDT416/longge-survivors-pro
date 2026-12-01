# 美术派单 Batch 7：新 Boss【虹夏】双阶段 + 突发运营事件像素插画头像（1 张 1024x1024 2×2）

> **工作目录**：`d:\Gemini\longge-survivors-pro`
> **画风参考原图（调用 `imagegen` 时务必附带参考图保持完全一致的 16-bit 粗黑描边像素风！）**：
> - `d:\Gemini\longge-survivors-pro\assets\refs\longge_full.png`
> - `d:\Gemini\longge-survivors-pro\assets\sprites\boss_jingsan_p1.png`

## 核心绘图铁律（必须严格遵守！）
1. **统一精致 16-bit 日系独立游戏像素风 (Crisp 16-bit Indie Pixel Art)**：粗黑 1~2px 像素描边，轮廓极其干净锐利，色彩明快且富有层次，2.5 头身 Q 版高颜值动漫像素比例！**严禁** 3D 渲染、模糊渐变、写实照片风！
2. **严禁任何可读文字、字母或数字**（不要画任何汉字、英文、数字！）。
3. **2×2 纯白底透明切片规范**：
   - 尺寸严格为 **`1024x1024`**（正方形），按 **2行×2列** 居中摆放在 4 个互不重叠象限（TL 左上、TR 右上、BL 左下、BR 右下），每格四周留足纯白安全边距（Margin >= 12%）。
   - 背景必须是 **纯平纯白 `#FFFFFF`**（flat solid pure white `#FFFFFF` background）。**严禁**画网格线、边框线、阴影、地面投影或文字标签！

---

## 本批次必须生成的 1 张文件（保存到 `d:\Gemini\longge-survivors-pro\assets\raw_gpt\`）：

### 1. `assets/raw_gpt/sheet_boss_hongxia_events.png` (`1024x1024`, 2x2, `#FFFFFF`)
- **TL (左上)**：**新 Boss「虹夏」一阶段（`boss_hongxia_p1`，朝左 facing LEFT，Boss 霸气比例）** —— 21岁飒爽元气却气场凌厉的青春少女 Boss！明亮暖金黄短发带侧面标志性可爱红白小发结/侧辫、锐利琥珀金眼眸，身穿红黑拼色潮流舞台皮夹克与百褶短裙、黑红长靴；右手紧握一柄泛着猩红血光与虹彩流光的细长太刀/长刃，左手虚按刀柄蓄势待发（呼应她的穿血直线蓄力与远距离斩击技能）！
- **TR (右上)**：**新 Boss「虹夏」二阶段觉醒态（`boss_hongxia_p2`，朝左 facing LEFT，Boss 暴走比例）** —— 同一位少女 Boss 虹夏的二阶段觉醒暴走形态！暖金长发与丝带飞舞、眼眸闪耀炽烈金红光芒、周身环绕虹彩与猩红交叉斩击剑气光环、长刃燃起灼目赤红血焰与金白星芒，压迫感十足！
- **BL (左下)**：**突发事件像素徽章「学业造假戳破」（`evt_academic_expose`，精致像素图标/徽章）** —— 一顶裂开冒烟的歪斜蓝黑像素学士帽，配上一张被巨大发光红色叉号撕成两半的虚假文凭卷轴与闪烁的红色感叹号警报灯（无文字）。
- **BR (右下)**：**突发事件像素徽章「发表暴言挂人」（`evt_rant_post`，精致像素图标/徽章）** —— 一台屏幕裂开喷出炽红火焰、雷电与夸张像素怒骂气泡图标（如红叉、骷髅、闪电符号，绝对不要文字）的发光复古手机与大喇叭！

---

## 验收要求
1. 必须调用 `imagegen` 真实生成并保存到 `d:\Gemini\longge-survivors-pro\assets\raw_gpt\sheet_boss_hongxia_events.png`。
2. 完成后核对文件存在、分辨率 `1024x1024`、纯白底四象限留白干净即可简洁回报。
