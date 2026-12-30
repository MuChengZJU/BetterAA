# BetterAA 站点 Logo 摆放与部署说明

![BetterAA Logo](../assets/betteraa-logo.svg)

- **矢量母本（首选）**：
  - [assets/betteraa-logo.svg](../assets/betteraa-logo.svg) — `viewBox="0 0 1000 1000"`，仅 `3.4 KB`（双黄 `AA` `#FFD100` + 绿箭头 `#00B259` + 探头小蛙，底色节点 `<rect id="background" fill="#FCF8EE"/>` 改为 `none` 即可透明）。
  - [web/public/betteraa-logo.svg](../web/public/betteraa-logo.svg) — 供 Vite / Cloudflare Pages 按 `/betteraa-logo.svg` 直出。
- **PNG 兼容回退（OG / iOS 主屏）**：
  - [assets/betteraa-logo.png](../assets/betteraa-logo.png) 与 [web/public/betteraa-logo.png](../web/public/betteraa-logo.png)（`150×150` PNG，`4.5 KB`，社交抓取与旧设备 `apple-touch-icon` 兼容用）。
- **已实际应用的预览页**：[helium-pk-v2.html](../helium-pk-v2.html)（SVG 与 PNG 均以内联 Base64 嵌入，保证离线打开零裂图；原稿 `design-explorations.html` 保持未改动供 PK）。

## 推荐摆放位置（遵循 Apple 极简 / Canvas-first）

| 位置 | 规格与形态 | 说明 |
| :--- | :--- | :--- |
| **顶部居中品牌胶囊（`.brand`）** | SVG 矢量，桌面 `24×24px`（圆角 `6.5px`）、4K `30×30px`、手机 `26×26px` | 任何 DPI/缩放比均无限锐利；暖米白 `#FCF8EE` 配 `1px rgba(0,0,0,0.08)` 细边与微投影。 |
| **浏览器标签页 Favicon** | `<link rel="icon" type="image/svg+xml" href="/betteraa-logo.svg" />` | 现代浏览器首选 SVG 图标，附 `alternate icon` PNG 回退。 |
| **iOS 主屏幕 / 社交分享 OG** | `apple-touch-icon` 与 `og:image` 用 PNG | 正式部署时 `og:image` 写完整 HTTPS 地址；建议后续由 SVG 再导出 `512×512` PNG 提升大卡片清晰度。 |
| **画布角落水印（不推荐）** | — | 遵循 Canvas-first，不在坐标图内叠加常驻水印以免遮挡散点或标签。 |

## 生产站（GPT / Kimi / Cloudflare Pages）部署步骤

1. 将 `assets/betteraa-logo.svg` 和 `assets/betteraa-logo.png` 复制到生产工程 `public/` 目录（本分支 `web/public/` 已放好）。
2. 在生产 `index.html` 的 `<head>` 中加入：

```html
<link rel="icon" type="image/svg+xml" href="/betteraa-logo.svg" />
<link rel="alternate icon" type="image/png" href="/betteraa-logo.png" />
<link rel="apple-touch-icon" href="/betteraa-logo.png" />
<meta property="og:image" content="https://betteraa.pages.dev/betteraa-logo.png" />
```

3. 在顶部品牌胶囊组件中使用：

```html
<img
  src="/betteraa-logo.svg"
  alt="BetterAA Logo"
  width="24"
  height="24"
  style="border-radius: 6.5px; border: 1px solid rgba(0,0,0,0.08); box-shadow: 0 1px 3px rgba(0,0,0,0.08); object-fit: cover; display: block;"
/>
```
