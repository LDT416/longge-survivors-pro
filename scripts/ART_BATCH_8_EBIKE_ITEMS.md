# 美术派单 Batch 8：龙哥电瓶车与 3 款全新街机道具像素素材（1 张 1024x1024 2×2）

> **工作目录**：`d:\Gemini\longge-survivors-pro`
> **画风参考原图（调用 `imagegen` 时请附带参考图保持一致的 16-bit 粗黑描边像素风！）**：
> - `d:\Gemini\longge-survivors-pro\assets\refs\longge_full.png`
> - `d:\Gemini\longge-survivors-pro\assets\sprites\prop_newsstand.png`

## 核心绘图铁律（必须严格遵守！）
1. **统一精致 16-bit 日系独立游戏像素风 (Crisp 16-bit Indie Pixel Art)**：粗黑 1~2px 像素描边，轮廓极其干净锐利，色彩明快高对比。**严禁** 3D 渲染、模糊渐变、写实照片风！
2. **严禁任何可读文字、字母或数字**（不要画车牌字、不要画汉字或英文！）。
3. **2×2 纯白底透明切片规范**：
   - 尺寸严格为 **`1024x1024`**（正方形），按 **2行×2列** 居中摆放在 4 个互不重叠象限（TL 左上、TR 右上、BL 左下、BR 右下），每格四周留足纯白安全边距（Margin >= 12%）。
   - 背景必须是 **纯平纯白 `#FFFFFF`**（flat solid pure white `#FFFFFF` background）。**严禁**画网格线、边框线、地面投影或文字标签！

---

## 本批次必须生成的 1 张文件（保存到 `d:\Gemini\longge-survivors-pro\assets\raw_gpt\`）：

### 1. `assets/raw_gpt/sheet_items_ebike.png` (`1024x1024`, 2x2, `#FFFFFF`)
- **TL (左上)**：**龙哥的无牌二手电瓶车（`item_ebike`，朝右 facing RIGHT，侧面经典街机骑乘视角！）** —— 一辆极其接地气又滑稽帅气的 16-bit 像素小电驴/二手电动踏板车！亮黄与红黑拼色车身、前面挂着塞满旧报纸的金属小车筐、圆形发光车头灯、两个小黑橡胶轮胎、后座贴着闪电贴纸（无任何文字与车牌号），侧面朝右方便程序直接叠在龙哥脚下骑乘飙车！
- **TR (右上)**：**白嫖不还超载充电宝（`item_superbattery`，精致 16-bit 像素道具图标）** —— 一块塞满高压电光、冒着青蓝与亮黄噼啪闪电火花的鼓包共享充电宝，带有电量满格发光条与高压闪电图标（无文字）。
- **BL (左下)**：**撤回控评时停遥控器（`item_timestop`，精致 16-bit 像素道具图标）** —— 一支泛着冰蓝与银白时空冷光的复古像素遥控器，上面有一个醒目的冰晶暂停符号按钮与发光天线，周身环绕迷你冰蓝时钟齿轮光晕（无文字）。
- **BR (右下)**：**假红包诱饵炸弹（`item_fakepacket`，精致 16-bit 像素道具图标）** —— 一枚华丽大红镶金边的春节红包，但封口处冒出一根嘶嘶燃烧着亮黄火花的黑火药引线，诱人又危险（无文字）！

---

## 验收要求
1. 必须调用 `imagegen` 真实生成并保存到 `d:\Gemini\longge-survivors-pro\assets\raw_gpt\sheet_items_ebike.png`。
2. 完成后核对文件存在、分辨率 `1024x1024`、纯白底四象限留白干净即可简洁回报。
