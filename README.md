# BetterAA · GPT 分支

此分支包含 AA Lens 的完整实现。界面入口为 `src/main.jsx`，图表与标签避让位于 `src/Chart.jsx`，布局样式位于 `src/style.css`。筛选、排序、前沿和配置解析在 `src/core.js` 中。比较不同前端时可以共用 `public/models.json` 的快照。

## 快速开始

需要 Node.js 22.12 或更高版本。同步脚本和 Python 测试需要 Python 3.10 或更高版本。

```sh
git clone --branch GPT https://github.com/MuChengZJU/BetterAA.git
cd BetterAA
npm ci
npm run dev
```

开发模式使用内置快照，无需密钥即可运行。执行 `npm test` 检查计算和同步逻辑，执行 `npm run build:pages` 构建 Cloudflare Pages 版本。

## AA Lens

一个中文模型榜单和帕累托图查看器。围绕两个选型问题设计，分别是“在给定预算、时限内，哪款模型得分最高”和“同型号提高思考档位，多花的钱和时间换回多少分”。

## 需求与验收

| 使用场景 | 实现与验收方式 |
| --- | --- |
| 大屏扫读 | 图表占据主区域，右侧为可滚动排名。悬停点或排名会双向高亮。大屏增加标签数量，可全屏、放大和拖动。 |
| 手机竖屏 | 图表在前，排名在下。触摸配置打开详情，底部弹层提供筛选。狭窄屏幕压缩标签，详情保留档位和全部可用数值。 |
| 比较同一型号 | 在筛选中依次选择系列、型号和思考强度。详情列出同型号全部档位，图表设置可连接各档位。 |
| 比较费用、时间和能力 | 三项指标任选两项，可交换横纵轴。默认横轴为美元对数刻度、纵轴为智能指数。费用切到纵轴时仍保留对数选项。 |
| 避免遮挡 | 按系列着色，智能标签避开点、其他标签和前沿线。小系列用“其他”统一着色，仍能独立筛选。按图例隐藏系列，点击前沿图例仅看前沿。可选虚线、点线、实线、隐藏及透明度。 |
| 以预算选型 | 筛选内设置最低分、单任务费用上限、分钟上限和是否仅开放权重。右侧搜索也会过滤图表。榜单可按任一指标排序。 |
| 复用和分析 | 本机保存视图，导出 SVG、CSV、链接或 JSON。AI 助手给出本地统计和常用条件匹配，也能复制当前数据和提示词交给外部 AI，再导入其 JSON。没有内置大模型服务，不上传查询。 |

例子：在 AI 助手输入“费用不超过 $1，得分至少 40”，或粘贴以下配置比较 GPT 和 Claude 的高强度档位。

```json
{
  "families": ["GPT", "Claude"],
  "efforts": ["high", "xhigh", "max"],
  "x": "cost",
  "y": "score",
  "log": true,
  "connections": true,
  "line": "虚线",
  "opacity": 70
}
```

数组留空表示不限。选填的 `models` 使用原始型号名，`maxCost` 单位为美元，`maxTime` 单位为分钟，`minScore` 指最低智能指数。导入配置以默认值为起点。链接携带筛选和图表选项。链接与本机视图都不冻结数据，不保存临时缩放位置。

## Cloudflare Pages 独立托管

前端使用 Cloudflare Pages 直接上传。每天北京时间 08:00，独立 Worker `betteraa-daily` 从 AA 抓取并校验数据。09:00 和 12:00 检查当天是否成功，尚未成功才重试。无需有人打开网页，不调用模型 API，也不依赖本地电脑或 ChatGPT 定时任务。

- Worker 仅设 Cron Trigger，没有公开写入接口。共享 KV 的 `latest` 保存最后一次成功快照，`history/YYYY-MM-DD` 保留 31 天。采集器每轮读取两个主页面，最多补充六个新增型号页面。
- Pages 仅在 `/models.json` 运行函数。KV 暂不可用时回退到构建内置快照。响应头 `X-BetterAA-Source` 区分 `kv` 和 `build`，正文包含 `updated` 和 `sync`。到 08:15 仍无当日数据会显示过期提示。
- 后续替换前端时，保留同源 `/models.json`、`_worker.js`、`_routes.json` 和 `AA_DATA` 绑定，只需重新发布 Pages。直接上传模式下推送 Git 分支不会触发发布。

### 发布步骤

安装 Wrangler 4 并运行 `wrangler login`。首次部署在同一账号创建 Pages 项目 `betteraa`（生产分支 `GPT`）和 KV 命名空间 `betteraa-data`。已有项目复用原绑定。将命名空间 ID 设为环境变量 `BETTERAA_KV_ID`，未设置时生成的配置仅供本地测试。

```sh
npm ci
npm test
npm run build:pages
wrangler deploy --config .cloudflare/refresh.json
(cd .cloudflare && wrangler pages deploy pages --project-name betteraa --branch GPT)
```

首次定时同步前可用已校验的快照初始化空 KV。发布后检查 `/models.json` 的来源、记录数和更新时间，并在 Cloudflare 控制台核对 Cron。Cloudflare 的用量按所用账户套餐计算。

本地调试用 `npm run dev`。用 `npm run sync` 更新内置快照，`npm run offline` 生成离线文件。旧的 `npm run build` 仅供兼容原托管方式。

## 数据来源与更新约定

数据来自 [Artificial Analysis 模型榜单](https://artificialanalysis.ai/leaderboards/models)、[Intelligence Index 评测页](https://artificialanalysis.ai/evaluations/artificial-analysis-intelligence-index) 和各型号的公开页面。AA Lens 是独立项目。品牌图标取自 LobeHub Icons，界面使用 Inter 和 Lucide。公开发布或再分发时请另行核对数据和商标的使用条件。

- 本次 v5.1.1 快照从公开榜单初始数据读取 320 条，收录其中 105 条有该版指数的配置，按型号名前缀分为 24 个系列、43 个型号。未提供本版指数的记录不参与排名。不同档位独立保留，原始名称和 ID 也保留。
- 单任务费用使用 AA 的加权美元数。单任务耗时为各项评测的任务耗时中位数按指数权重加权，原值以秒存储。评测总费用、每百万 Token 报价、单任务 Token 开销分别列出，不能相互替代。各项公开值描述评测工作负载，实际业务成本会有差异。
- 105 条均有输入和输出 Token。Muse Wonder Full (Max) 缺少费用和时间。Command A+ 和 North Mini Code 在源数据的费用为零，保留原值。对数轴排除非正费用，默认入图 102 条，前沿 18 条。榜单保留未入图项。切到线性费用轴可看零费用点。
- 前沿只针对当前筛选和当前两轴定义，得分最大化，时间和费用最小化。若另一个配置两项都不差且至少一项严格更好，当前点即被支配。使用未四舍五入的原值计算，完全相同的并列点均保留。
- 两个主页面都必须能解析且版本一致。数量骤减、重复 ID 或关键列缺失时拒绝覆盖快照。型号页明细只在 ID、版本、分数匹配时合并。上游结构变化可能需要调整 worker/index.js 和 scripts/sync.py。
