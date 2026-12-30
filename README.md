# BetterAA · Better Artificial Analysis

**[产品需求与验收文档（Kimi 开发入口）](docs/PRD.md)**

[正式站](https://betteraa.pages.dev/) 已部署到 Cloudflare Pages。Kimi 本轮只优化前端，先读需求文档第 5.1–5.5 节及第 6、7 节。页面通过同源 [`/models.json`](https://betteraa.pages.dev/models.json) 读取数据，独立 Worker 每日更新。

在手机和大屏上比较 Artificial Analysis 模型的智能指数、单任务费用与耗时。用帕累托前沿找出在预算和时间限制下值得进一步比较的模型与思考档位。

## 套餐与视图配置（待实现）

用户可在网页编辑方案，或复制调研提示词给自己的 Agent，导入一份 JSON 同时设置套餐价格、未覆盖模型的显示策略、坐标和筛选。见 [需求文档](docs/PRD.md)、[示例配置](docs/profile.example.json) 和 [JSON Schema](docs/profile.schema.json)。示例中的价格和汇率仅供测试。

## 分支

- [GPT](https://github.com/MuChengZJU/BetterAA/tree/GPT) 包含 AA Lens 的 React 界面、数据同步、部署脚本与测试。
- [Gemini](https://github.com/MuChengZJU/BetterAA/tree/Gemini) 包含 TypeScript 界面、厂商 Logo、分层筛选和历史快照分析。
- `Kimi` 为前端开发分支，以需求文档指定的 `GPT` 代码为基线。
- `main` 存放需求和验收说明。推送 GitHub 不会自动发布生产站。

## 比较前端时建议检查

1. 在 390 × 844 和 3840 × 2160 视口下，能否分辨密集点、型号、思考强度和费用。
2. 交换费用、耗时和智能指数后，前沿是否正确更新。对数轴应排除零费用点，榜单仍保留原值。
3. 选择同一型号的多个档位，比较不同预算下的最高得分，检查筛选与排名是否联动。
4. 使用相同的数据快照对照各实现，避免上游数据变化影响结果。

项目与 [Artificial Analysis](https://artificialanalysis.ai/) 无隶属关系。数据来源与各版本运行说明见对应分支。
