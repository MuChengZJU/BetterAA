# BetterAA · Artificial Analysis Pareto & Leaderboard Studio

免 API Key 的 Artificial Analysis 实时榜单抓取与双端（27 寸 4K 电脑横屏 / 手机竖屏）帕累托分析工作台。

## 目录结构

```text
261230-BetterAA/
├── pyproject.toml           # Python/uv 项目配置（爬虫零外部依赖，纯标准库即可运行）
├── scraper/
│   └── scrape_aa.py         # 免 Key Next.js RSC 持续爬虫（抓取 320+ 模型 + 59 厂商 Logo + 历史快照）
├── data/
│   ├── latest.json          # 最新一次抓取的结构化全量数据
│   └── snapshots/           # 历史时间戳快照（用于前端 Snapshot Diff 对比）
└── web/                     # React + TypeScript + Vite + Tailwind CSS v4 前端工作台
    ├── public/data/         # 自动同步的 latest.json 与 snapshots 索引
    ├── public/logos/        # 本地缓存的 59 个厂商 SVG/PNG Logo
    └── src/
        ├── lib/analytics.ts # 帕累托前沿、思考轨迹、甜点档边际收益、路由推荐与快照对比引擎
        ├── lib/nlConfig.ts  # 免 Key 中英文自然语言筛选解析器 + 可选 OpenAI 兼容 LLM 接口
        └── components/      # ParetoChart / FilterSidebar / AnalysisPanel / LeaderboardPanel
```

## 快速启动（支持 uv / python3 / nvm / npm）

### 1. 更新最新榜单数据（免 Key，可随时重复运行）

```bash
# 使用 uv 或直接 python3（零第三方依赖）
uv run scraper/scrape_aa.py
# 或
python3 scraper/scrape_aa.py
```

常用参数：
- `--no-logos`：跳过重复检查厂商 Logo（日常增量刷新更快）
- `--force-logos`：强制重新下载全部厂商 Logo
- `--dry-run`：仅解析并打印统计信息，不写入文件

### 2. 启动前端工作台（支持局域网手机竖屏直接访问）

```bash
cd web
npm install
npm run dev
```

启动后：
- 电脑 4K 屏打开 `http://localhost:5173`（支持点击顶栏 **双图联动** 同时查看 `Score × Cost` 与 `Score × Time`）
- 同一局域网下的手机浏览器打开终端输出的 `Network: http://<你的局域网IP>:5173` 即可体验手机竖屏触控磁吸视图
- 本地 dev 模式下点击页面顶栏 **同步** 按钮，会直接触发后端执行 `scraper/scrape_aa.py --no-logos` 并自动刷新图表与历史快照

## 给 AI Agent 的操作接口

1. **命令行数据更新**：直接运行 `python3 scraper/scrape_aa.py --no-logos`（或 `uv run scraper/scrape_aa.py`），读取 `data/latest.json`。
2. **前端视图编程控制**：页面挂载了全局对象 `window.__BETTER_AA__`：
   - `window.__BETTER_AA__.getConfig()`：获取当前 `FilterConfig` JSON
   - `window.__BETTER_AA__.setConfig(patch)`：增量更新筛选、坐标轴、连线层或预算约束
   - `window.__BETTER_AA__.applyPrompt("中美头部最新一代，对比 GPT-6.3 Astra 全档位，≤$5")`：直接用自然语言切换视图
   - `window.__BETTER_AA__.resetConfig()`：重置默认视图
3. **URL 状态直达**：支持通过 `/?config=<URL-encoded JSON>` 分享或打开任意自定义视图。

> Data sourced from [Artificial Analysis](https://artificialanalysis.ai).
