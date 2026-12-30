# BetterAA · Better Artificial Analysis

**[产品需求与验收文档（Kimi 开发入口）](docs/PRD.md)**

先阅读双端画布布局、真实数据口径和验收用例。目标部署为 Cloudflare Pages，数据由独立定时任务更新。

在手机和大屏上比较 Artificial Analysis 模型的智能指数、单任务费用与耗时。用帕累托前沿找出在预算和时间限制下值得进一步比较的模型与思考档位。

## 分支

- [GPT](https://github.com/MuChengZJU/BetterAA/tree/GPT) 包含 AA Lens 的 React 界面、数据同步、部署脚本与测试。
- [Gemini](https://github.com/MuChengZJU/BetterAA/tree/Gemini) 包含 TypeScript 界面、厂商 Logo、分层筛选和历史快照分析。
- `Kimi` 为计划中的整合分支，开发前从 `main` 创建。
- `main` 作为共同起点，供后续比较与整合。

## 比较前端时建议检查

1. 在 390 × 844 和 3840 × 2160 视口下，能否分辨密集点、型号、思考强度和费用。
2. 交换费用、耗时和智能指数后，前沿是否正确更新。对数轴应排除零费用点，榜单仍保留原值。
3. 选择同一型号的多个档位，比较不同预算下的最高得分，检查筛选与排名是否联动。
4. 使用相同的数据快照对照各实现，避免上游数据变化影响结果。

项目与 [Artificial Analysis](https://artificialanalysis.ai/) 无隶属关系。数据来源与各版本运行说明见对应分支。
