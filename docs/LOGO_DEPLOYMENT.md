# BetterAA 站点 Logo 摆放与部署说明

![BetterAA Logo](../assets/betteraa-logo.png)

- **源文件位置**：
  - [assets/betteraa-logo.png](../assets/betteraa-logo.png) — 仓库统一品牌母本（`150×150` PNG，`4.5 KB`，双黄 `AA` + 绿箭头 + 探头小蛙，暖米白底色）。
  - [web/public/betteraa-logo.png](../web/public/betteraa-logo.png) — 供 Vite / Cloudflare Pages 静态直出（路径 `/betteraa-logo.png`）。
- **已实际应用的预览页**：[helium-pk-v2.html](../helium-pk-v2.html)（以 Base64 内联嵌入，保证离线打开零裂图；原稿 `design-explorations.html` 保持未改动供 PK）。

## 推荐摆放位置（遵循 Apple 极简 / Canvas-first）

| 位置 | 规格与形态 | 说明 |
| :--- | :--- | :--- |
| **顶部居中品牌胶囊（`.brand`）** | 桌面 `24×24px`（圆角 `6.5px`）、4K `30×30px`、手机 `26×26px` | 取代原通用蓝色小圆点；暖米白底色搭配 `1px rgba(0,0,0,0.08)` 细边与微投影，像一枚精致的 iOS/macOS 应用图标，不抢图表视觉重心。 |
| **浏览器标签页 Favicon** | `<link rel="icon" type="image/png" href="/betteraa-logo.png" />` | `150×150` 仅 `4.5 KB`，在 Retina 屏标签页上清晰锐利。 |
| **iOS 主屏幕 / PWA 图标** | `<link rel="apple-touch-icon" href="/betteraa-logo.png" />` | 建议正式版另导出一张 `180×180` 或 `512×512` 更高分辨率矢量/SVG 母本，避免大尺寸拉伸发糊。 |
| **社交分享封面（OG）** | `<meta property="og:image" content="https://betteraa.pages.dev/betteraa-logo.png" />` | 正式部署时使用绝对 HTTPS 地址（微信 / X / Discord 抓图需完整域名）。 |
| **画布角落水印（不推荐）** | — | 主画布遵循 Canvas-first，不要在坐标图内叠加常驻水印，以免遮挡散点或标签。 |

## 生产站（GPT / Kimi / Cloudflare Pages）部署步骤

1. 将 `assets/betteraa-logo.png` 复制到生产工程的 `public/betteraa-logo.png`（`web/public/betteraa-logo.png` 已放好一份）。
2. 在生产 `index.html` 的 `<head>` 中加入：

```html
<link rel="icon" type="image/png" href="/betteraa-logo.png" />
<link rel="apple-touch-icon" href="/betteraa-logo.png" />
<meta property="og:image" content="https://betteraa.pages.dev/betteraa-logo.png" />
```

3. 在顶部品牌胶囊组件中替换圆点为：

```html
<img
  src="/betteraa-logo.png"
  alt="BetterAA Logo"
  width="24"
  height="24"
  style="border-radius: 6.5px; border: 1px solid rgba(0,0,0,0.08); box-shadow: 0 1px 3px rgba(0,0,0,0.08); object-fit: cover; display: block;"
/>
```

4. 如后续提供更高清的原图/SVG，直接同名覆盖 `assets/betteraa-logo.png` 与 `public/betteraa-logo.png` 即可零代码升级。
