# BetterAA（Kimi 分支）前端交付证据

## 1. 范围与保护边界

- 分支：`Kimi`（基于 GPT 实现分支 `origin/GPT` 的 `51f53d8` 开发），仅本地提交，未推送、未部署。
- 仅改动前端代码（`src/`、`index.html`）、前端测试（`tests/acceptance.test.js`、`tests/browser.js`）与交付证据（`evidence/`）。
- 已核对无改动（`git diff` 为空）：`cloudflare/`、`worker/`、`scripts/`、`public/models.json`、`package.json`、锁文件、`vite.config.js`、既有测试 `tests/core.test.js`、`tests/cloudflare.test.js`、`tests/site.test.js`、`tests/test_sync.py`。
- 本地 `main` 引用保持 `0d4c031` 不变，`origin/GPT`（`51f53d8`）、`origin/Gemini`（`11eec51`）不变。
- 未引入任何新 npm 依赖；示例中的月费/单价仅来自 PRD 提供的演示配置 `profileExample`，不内置为生产套餐价格。

## 2. 数据快照信息

| 项目 | 值 |
| --- | --- |
| 回退/固定快照版本（AA Intelligence Index） | `v5.1.1`（文件字段 `version` = `"5.1.1"`） |
| 快照更新时间 `updated` | `2026-12-30T04:25:47+00:00` |
| 北京时间显示 | `2026-12-30 12:25:47（UTC+8）`（紧凑格式 `12-30 12:25 北京时间`） |
| 原始目录总数 `total` | `320` |
| 收录并含本版分数的记录 `models.length` | `105` |
| 定时刷新调度（未改动后端逻辑，仅展示） | 每日 `00:15 UTC`（北京时间 `08:15`）；`stale`/`refreshing` 时 15 分钟复查 |

## 3. 本地预览与复现命令

```bash
npm install            # 若依赖未安装
npm run dev            # 本地开发预览（默认 http://localhost:5173）
npm test               # 单元/契约/验收测试：node --test tests/*.test.js + python3 unittest
npm run e2e            # 自包含浏览器验收（自动构建到系统临时目录、起随机端口静态服务，不占用 5173）
npm run build:pages    # 本地 Pages 构建验证（未设置 BETTERAA_KV_ID 时输出 LOCAL_ONLY，不部署）
npm run build          # 本地静态站构建验证（scripts/build-site.mjs 自检）
```

- 浏览器二进制：默认使用 Playwright 缓存的 `chromium_headless_shell-1259`（如路径不同可通过环境变量 `CHROME=/path/to/chrome` 覆盖）。
- 测试过程拦截同源 `/models.json` 并回放假定响应（`X-BetterAA-Source: kv`），不触发任何生产抓取、不调用真实付费模型（BYOK 用路由 mock `api.openai.com`）。

## 4. 自动化测试结果（固定快照）

- `npm test`：Node 测试 **25/25 通过**（含新增 `tests/acceptance.test.js` 15 项：A1–A5、B1–B6 精确公式/优先级/错误字段定位/重复键与原型键拦截/提示词与字节级 roundtrip/CSV BOM 与防公式注入/BYOK mock/A9 调度），Python 测试 **2/2 通过**。
- `npm run e2e`：**16 组全部通过**，页面 `pageerror` 为 0，非预期浏览器 console error 为 0；逐场景截图输出至 `evidence/screenshots/`，结构化摘要见 `evidence/e2e-results.json`。
- `npm run build:pages`：成功，`.cloudflare/pages` 含 `_worker.js`（来自 `cloudflare/pages.js`）、`_routes.json`（`include: ["/models.json"]`）、回退快照 `models.json` 与静态资源。
- `npm run build`：成功（`AA Lens` 标题自检通过，`build/assets` 仅含允许扩展名）。

### PRD 验收条目对应关系

| 编号 | 验证位置 | 关键实测结果 |
| --- | --- | --- |
| A1 | `acceptance.test.js` + e2e | 目录 320、含分数 105、入图 102、前沿 18；3 条未绘制在榜单可查（`.rank-row.off-chart` = 3）；标签卡片矩形两两重叠数为 0；桌面图例不遮 X 轴刻度 |
| A2 | `acceptance.test.js` + e2e | 线性费用轴 104 入图；Command A+、North Mini Code 恢复；Muse Wonder Full (Max) 费用与时间双缺失仍不入图（提示 `1 条缺坐标未入图`） |
| A3 | `acceptance.test.js` + e2e（GPT 预设 23 入图） | 只看 GPT 23 匹配 / 15 前沿；Astra 6 档 5 前沿；Persistent 费用高于 Max、得分低于 Max |
| A4 | `acceptance.test.js` + e2e（预算预设 6 入图） | 费用 ≤$1、≤10 分钟、≥40 分共 6 条，最高 GPT-6.2 Sol (Xhigh)（51.794 分、0.7326 USD、352.16 s） |
| A5 | `acceptance.test.js` + e2e | 六种轴对交换对称（对数开关跟随费用轴）、完全并列全保留、费用与耗时同取小值、空结果恢复、标签关闭仍保留全部散点、Token 口径切换不重复计入 reasoning |
| A6 | e2e（桌面 1440×900 / 手机 390×844 / 4K 3840×2160 / 小屏 320×700） | 全量/仅前沿/GPT/预算预设双端正常；标签矩形零重叠；手机半屏抽屉上方保留选中标签（`09-rank-sheet-mob.png`）；图例嵌入覆盖统计条且不压刻度；缩放/定位不改入图集合 |
| A7 | e2e + `acceptance.test.js` | 非私密链接（含 `maxTime`/`minScore`）跨上下文点集一致；CSV 带 UTF-8 BOM、单位表头与计价来源列；SVG/JSON 导出文件有效且不含套餐价格或密钥 |
| A8 | `acceptance.test.js` + e2e | 无 Key 本地功能可用；填 Key 后外部请求 0、`localStorage` 不含 Key；401 报错后本地功能仍可用；mock 有效返回仅在显式点击后发出 1 次请求、预览确认后才应用 |
| A9 | e2e（Playwright `route` 回放）+ 单测 | `kv` + `current` 正常无横幅；`stale` 显示过期横幅；随后断网刷新显示「网络读取失败，已保留上次可用数据」且 102 点保留；首载 HTTP 502 显示错误页，点击「重新加载数据」后恢复 102 点 |
| A10 | git diff 核对 + 本地构建检查 + e2e 换数据测试 | 后端/调度/Cloudflare/同步脚本零改动；Pages 产物保留 `_worker.js`、`_routes.json`、`models.json`；替换 `updated` 与模型分数后的新快照下筛选、榜单→定位→详情、图上选中标签联动正常 |
| A11 | 见第 7 节清单（发布后由维护者执行） | 未在本地伪造线上 KV 更新结果 |
| B1 | `acceptance.test.js` + e2e 桌面与手机 UI 全流程 | 示例应用后：20 入图、套餐命中 5、API 回退 15、前沿 6；`unmatched: hide` 后 5 入图、4 前沿、榜单共 5 条、套餐徽标 5、CSV 6 行（表头 + 5 条）；切纯 API 模式恢复 20 点 / 10 前沿 |
| B2 | `acceptance.test.js` | personal：Astra High ≈ ¥0.287204、Astra Medium ≈ ¥0.173167、Luna High ≈ ¥0.012181、Neon Medium 固定 ¥1.65；full：Astra Medium ≈ ¥0.138533，固定单价规则不变；优先级与覆盖规则精确断言 |
| B3 | `acceptance.test.js` + 详情面板 | 移除时间/档位筛选后 Neon High 在回退（API USD×7.2）或隐藏间切换，其他 Google 型号不套用 Medium 单价；详情 `计价明细` 显示规则来源与估值日期 |
| B4 | `acceptance.test.js` + e2e | 重复厂商、重复规则目标、负数、0 利用率、同级多计价字段、错型号/版本、重复 JSON 键、`__proto__`、`1e400` 均报 `字段：...` 且不改画布与本地存储；取消预览不改状态；月费/单价为 0 合法且仅在费用线性轴绘制（单测覆盖） |
| B5 | `acceptance.test.js` + e2e（桌面与手机剪贴板） | 提示词无 `{{...}}` 占位符、默认不含用户私有价格；复制提示词/JSON 预览/应用全程外部模型请求 0；`betteraa.profile.v1` 只在确认应用时写入；手机复制→桌面/新上下文导入完整 v1 导出文件后入图点集一致；依赖套餐的分享链接暂停 `maxCost` 并临时按 USD API 显示，不覆盖接收方本地套餐且完整提示可读 |
| B6 | `acceptance.test.js` + e2e | 旧平铺视图 JSON 按 USD API 语义解析并保留已存套餐；空套餐 + `hide` 触发 0 点全隐藏空态与「显示 API 模型 / 编辑套餐」恢复入口；Token 轴切换正常；恢复原价后 AA 原值不变 |

## 5. 截图索引（`evidence/screenshots/`）

| 场景 | 桌面截图 | 手机 / 其它视口截图 |
| --- | --- | --- |
| 默认全量（对数费用 × 指数） | `01-default-desk.png`（1440×900） | `01-default-mob.png`（390×844） |
| 线性费用轴找回零费用点 | `02-linear-desk.png` | `02-linear-mob.png` |
| 仅前沿（18 点） | `03-frontier-desk.png` | `03-frontier-mob.png` |
| GPT 全档位（23 点） | `04-gpt-desk.png` | `04-gpt-mob.png` |
| 预算内最优（6 点） | `05-budget-desk.png` | `05-budget-mob.png` |
| 官方示例差异预览（未生效） | `06-pricing-preview-desk.png` | `06-pricing-preview-mob.png`（自动展开全屏并滚入预览） |
| 个人实际 + API 回退应用后 | `07-personal-applied-desk.png` | `07-personal-applied-mob.png` |
| 未覆盖策略改为隐藏（5 点 / 4 前沿） | `08-unmatched-hide-desk.png` | `08-unmatched-hide-mob.png` |
| 榜单 / 选中标签避让与详情联动 | `09-rank-sheet-desk.png` | `09-rank-sheet-mob.png` |
| 详情计价明细与档位比较 | `10-detail-pricing-desk.png` | `10-detail-pricing-mob.png` |
| 可选真实 AI（BYOK）面板 | `11-byok-ai-desk.png` | `11-byok-ai-mob.png` |
| 深色主题 | `12-dark-desk.png` | `12-dark-mob.png` |
| 其它关键状态 | `13-4k-personal.png`（3840×2160）、`15-a9-stale-banner.png`、`16-share-notice-desk.png`、`17-all-hidden-recovery-desk.png`、`18-4k-pricing-form.png` | `14-small-mobile-320.png`（320×700 小屏套餐面板） |

## 6. 迭代中通过截图与 e2e 发现并修复的前端缺陷

1. `DetailPanel.jsx` 残留未导入的 `money()` 导致打开详情崩溃 → 改为 `moneyIn(model.evalCost, "USD")` 并标明 USD 单位，加入全浮层渲染冒烟测试。
2. 桌面图例（`bottom: 56`）覆盖 X 轴刻度 → 上移至 `bottom: 88`（图例仍纳入标签避让障碍），手机保持 `bottom: 68` 并限制系列 chips 数量为 3 避免截半字。
3. 4K 下 `topObstacle` 按宽度阈值过滤忽略顶部卡片 → 改为按障碍类型计算，并给预设条加 `data-obstacle="presetStrip"`。
4. 手机端套餐预览在半屏抽屉中不可见 → 预览/报错出现自动切全屏并平滑滚入视野。
5. 表单币种切换「按新旧汇率自动折算」后快照币种未更新导致 `currencyChanged` 永远为真 → 同步更新快照币种与汇率。
6. Toast 遮挡轴标题/图例、分享降级横幅覆盖筛选 chips 且被省略号截断 → Toast 移至顶部预设条下方单行显示并纳入 `topObstacle` 动态避让；横幅移至筛选 chips 下方并允许完整换行。
7. 线性轴下「恢复对数轴」按钮对缺坐标点有误导 → 线性轴显示静态「N 条缺坐标未入图」，仅在可恢复的对数轴显示「切线性轴找回」。

## 7. 未完成项与发布后维护者检查清单（A11）

- **未完成项**：Kimi 负责的 A1–A10、B1–B6 全部完成并通过自动化与截图复核；无前端未完成功能项。**A11 属于上线后正式站检查**，按需求不在本地伪造、不执行部署。
- 维护者发布后可按以下步骤执行 A11（电脑与手机分别匿名窗口打开正式站）：
  1. 确认页面匿名可访问，默认费用对数轴 × 指数画布渲染（约 102 点入图、18 前沿，具体随当日最新数据变化），检查页脚/画布底部快照时间与版本。
  2. 浏览器开发者工具 Network（或 `curl -sI`）检查 `GET /models.json`：确认响应头 `X-BetterAA-Source: kv`（而非 `build`），JSON 内 `sync` 字段为 `"current"`。
  3. 核对 JSON 的 `version`（如 `5.1.1`）、`updated`（ISO 时间）、`total` 与实际 `models.length` 记录数一致，且与页面显示的北京时间（UTC+8）一致。
  4. 等待下一次北京时间 `08:15`（`00:15 UTC`）定时任务窗口过后，再次请求 `/models.json` 核对 `updated` 时间确实推进（不能仅凭 HTTP 200 判断更新成功）；若 `sync` 为 `stale` 或响应头缺失，检查 KV `AA_DATA` 绑定、Cron 触发器与 Worker 日志。
