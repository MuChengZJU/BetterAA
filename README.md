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

开发模式使用内置快照。执行 `npm test` 检查计算和同步逻辑，执行 `npm run build` 构建 Worker。无需密钥即可在本地运行。发布到自己的 Sites 项目时，复制 `.openai/hosting.example.json` 为 `.openai/hosting.json`，填写自己的项目 ID 再构建。该文件已从版本控制排除。此仓库不会自动部署。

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

数组留空表示不限。选填的 `models` 使用原始型号名，`maxCost` 单位为美元，`maxTime` 单位为分钟，`minScore` 指最低智能指数。导入配置以默认值为起点。链接携带筛选和图表选项，访问者还需要相应站点权限。链接与本机视图都不冻结数据，不保存临时缩放位置。

## 独立托管

托管版运行在 Sites 的 Cloudflare Worker，所有者登录后可访问。R2 持久化存放最新成功快照，浏览器本地保存筛选视图。站点不依赖开发机，不使用 GPT 调度或模型 API。

北京时间每天首次读取 /models.json 时同步。网页开着时跨天自动检查，切回标签页也检查。无人访问且所有标签页关闭时不会发起网络请求，下次打开补查当日数据。每天成功一次后复用结果。失败时继续返回旧数据，一小时后可重试。站点内置初始快照，R2 暂不可用时仍能浏览。状态 current、updated、refreshing、stale 分别表示当天缓存、刚更新、其他设备正在更新、回退快照。

- Node 22.12+ 和 Python 3.10+。执行 npm ci、npm test、npm run build。构建输出为 dist/server/index.js，配置后同时生成 dist/.openai/hosting.json，托管要求绑定名 BUCKET 的 R2。发布时使用与源码版本一致的构建产物。
- worker/index.js 负责在线采集及快照读写，每次最多两个主页面和六个新增型号页面。版本变化导致大量新增明细时，后续访问日继续补齐。
- npm run dev 用内置快照调试界面。npm run sync 用 Python 更新内置快照。npm run offline 生成 offline/AA-Lens.html。
- npm test 覆盖前沿、轴方向、空值、配置、页面解析、跨日、并发和失败回退。运行 npm run offline 后，在一个终端运行 python3 -m http.server 4173 --bind 127.0.0.1 --directory offline，在另一个终端运行 URL=http://127.0.0.1:4173 npm run e2e。可用 CHROME 指定 Chromium 路径。

## 数据来源与更新约定

数据来自 [Artificial Analysis 模型榜单](https://artificialanalysis.ai/leaderboards/models)、[Intelligence Index 评测页](https://artificialanalysis.ai/evaluations/artificial-analysis-intelligence-index) 和各型号的公开页面。AA Lens 是独立项目。品牌图标取自 LobeHub Icons，界面使用 Inter 和 Lucide。公开发布或再分发时请另行核对数据和商标的使用条件。

- 本次 v5.1.1 快照从公开榜单初始数据读取 320 条，收录其中 105 条有该版指数的配置，按型号名前缀分为 24 个系列、43 个型号。未提供本版指数的记录不参与排名。不同档位独立保留，原始名称和 ID 也保留。
- 单任务费用使用 AA 的加权美元数。单任务耗时为各项评测的任务耗时中位数按指数权重加权，原值以秒存储。评测总费用、每百万 Token 报价、单任务 Token 开销分别列出，不能相互替代。各项公开值描述评测工作负载，实际业务成本会有差异。
- 105 条均有输入和输出 Token。Muse Wonder Full (Max) 缺少费用和时间。Command A+ 和 North Mini Code 在源数据的费用为零，保留原值。对数轴排除非正费用，默认入图 102 条，前沿 18 条。榜单保留未入图项。切到线性费用轴可看零费用点。
- 前沿只针对当前筛选和当前两轴定义，得分最大化，时间和费用最小化。若另一个配置两项都不差且至少一项严格更好，当前点即被支配。使用未四舍五入的原值计算，完全相同的并列点均保留。
- 两个主页面都必须能解析且版本一致。数量骤减、重复 ID 或关键列缺失时拒绝覆盖快照。型号页明细只在 ID、版本、分数匹配时合并。上游结构变化可能需要调整 worker/index.js 和 scripts/sync.py。
