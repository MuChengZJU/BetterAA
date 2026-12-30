# BetterAA · Better Artificial Analysis

[打开在线版](https://betteraa.pages.dev/) · [查看每日数据](https://betteraa.pages.dev/models.json) · [运行代码（GPT 分支）](https://github.com/MuChengZJU/BetterAA/tree/GPT) · [需求与验收](https://github.com/MuChengZJU/BetterAA/blob/main/docs/PRD.md)

用一张帕累托图比较大模型的得分、单任务费用、耗时与 Token。可以给每个型号单独选思考档位，也可以填入订阅实付价，看看换成自己的套餐后，哪些模型仍然划算。

免登录，无需 API Key。页面适配电脑和手机。每日采集由 Cloudflare 定时执行，不调用大模型。

<table>
  <tr>
    <td width="77%"><img src="docs/images/desktop.png" alt="电脑横屏同时比较 Claude、GPT 和 Gemini 的不同思考档位"></td>
    <td width="23%"><img src="docs/images/mobile.png" alt="手机竖屏使用底部对比卡切换档位"></td>
  </tr>
</table>

## 第一次使用

1. **先看左上方。** 默认横轴是单任务 API 费用，对数刻度下往右一格代表相同的倍数变化。纵轴是智能指数，越高越好。蓝色前沿上的点，在当前候选中找不到一个既不更贵、得分又不更低，且至少一项更好的替代项。
2. **挑几个型号。** 搜索模型或厂商，打开「筛选」选择系列、型号和思考强度。电脑点「家族对比」，手机点「对比」。在底部卡片分别切换档位，就能看出多花的时间和费用换来了多少分。
3. **查看密集区域。** 用滚轮或双指缩放，拖动平移。点图标锁定具体档位。找不到标签时从「榜单」定位，那里也能按得分、时间、费用和 Token 排序。
4. **换一个问题。** 打开「计价/导入」，任选横纵轴。想比较响应速度就用耗时和得分，想比较生成长度就选 Token 和得分，再选输出、思考或回答。切轴或调整筛选后，前沿会重新计算。

图中每个点对应一个型号的一个档位。得分越高越好，费用、耗时和 Token 越低越好。缺少坐标值的记录会留在普通榜单里并标为「未入图」。零费用可以切到线性费用轴查看。总 Token 等于输入加总输出，总输出已含思考部分。切换 Token 口径不会改写 API 费用。

## 按自己的套餐比较

「计价/导入」在电脑和手机横屏的顶栏、手机竖屏的底栏。启用套餐后，入口会显示当前模式。可在「手动编辑」里填入 OpenAI、Anthropic、Google 的套餐，每家一次启用一套。其他厂商和未覆盖的档位可以沿用 API 原价，或从图表与榜单一起隐藏。

假设某任务的 AA 原价是 2 美元，每美元兑换 7.2 元。你的月费实付 100 元，估计套餐用满相当于 400 美元 API 用量，平时只用到一半。

| 模式 | 单任务计算 | 示例结果 |
| --- | --- | ---: |
| API 原价 | 美元原价 × 本币汇率 | 14.40 元 |
| 订阅用满 | 美元原价 × 本币月费 ÷ 月等值美元 | 0.50 元 |
| 个人实际 | 订阅用满成本 ÷ 利用率 | 1.00 元 |

以上数字仅演示算法。等值额度来自你自己的统计或调研，受模型组合、限额窗口和地区影响。这里算的是分摊成本，实际账单以服务商为准。

### 用 JSON 复用计价和视图

- **先试示例。** 复制 [示例配置](https://github.com/MuChengZJU/BetterAA/blob/main/docs/profile.example.json) 的原始内容到「粘贴 JSON」，或下载后「导入文件」。点「解析并预览差异」，核对命中、回退和隐藏数量，再确认应用。示例包含筛选条件，想保留当前视图可以去掉整个 `view`。
- **让自己的 AI 配置。** 点「复制 AI 调研提示词」，交给自己的 Agent，补充所在地区、实付月费、用量统计或偏好的筛选条件。将它返回的 v1 JSON 导入。网页只生成提示词，是否调用外部服务、产生费用由你决定。
- **理解优先级。** 精确型号与档位优先，其次是型号，再次是套餐默认规则。`monthlyApiEquivalent` 表示月等值美元。`costFactor` 直接乘美元原价得到本币成本。`taskCost` 是指定档位的本币单任务价。每条规则只能选一种，固定系数和固定单价无需再乘汇率。详见 [JSON Schema](https://github.com/MuChengZJU/BetterAA/blob/main/docs/profile.schema.json)。
- **保存和迁移。** 可撤销上次变更、命名保存多套方案，或导出 JSON 到另一台设备。方案保存在本浏览器，清除站点数据会丢失。导出文件可能含月费和使用率，分享前请检查。不要填写密码、Cookie 或 API Key。

## 在本机运行

**默认分支 `main` 放文档，完整应用在 `GPT` 分支。** 下面的命令适用于 Bash 或 zsh。建议 Node.js 24 LTS、npm 和 Python 3.10+。仅启动前端不需要 Python。

```sh
git clone --branch GPT https://github.com/MuChengZJU/BetterAA.git
cd BetterAA
npm ci
npm run dev
```

打开终端显示的地址，通常是 [localhost:5173](http://localhost:5173/)。本地直接读取 `public/models.json`，无需配置 Cloudflare。要在同一可信局域网的手机上预览，可用 `npm run dev -- --host 0.0.0.0`，然后打开终端显示的局域网地址。

| 命令 | 用途 |
| --- | --- |
| `npm test` | 测试计价、前沿、JSON 校验、采集和 KV 回退 |
| `npx playwright install chromium` | 首次安装浏览器测试所需的 Chromium |
| `npm run e2e` | 保持开发服务运行，在第二个终端测试手机、桌面和 4K 视口。端口不同可设置 `URL_TEST` |
| `npm run sync` | 从 AA 更新本地快照，会写入 `public/models.json`，不会更新线上 KV |
| `npx vite build` | 在 `dist/` 生成静态站点，可部署在域名根目录。纯静态部署需自行定期同步并重新构建 |

## 自部署到 Cloudflare Pages

完整部署由 **Pages + 定时 Worker + 一份共享 KV** 组成。浏览器只读同源 `/models.json`。Worker 定时校验并写入 KV，即使没有访客也会更新。费用按自己的 Cloudflare 套餐及用量计算。

### 1. 首次创建资源

在上述 `GPT` 分支的项目根目录执行。把 `my-betteraa-demo` 换成自己可用的项目名，使用小写字母、数字和短横线。已有资源可跳到下一步，复用原项目和 KV。

```sh
npx wrangler@4 login
npx wrangler@4 whoami
export BETTERAA_PROJECT=my-betteraa-demo
npx wrangler@4 pages project create "$BETTERAA_PROJECT" --production-branch GPT
npx wrangler@4 kv namespace create "${BETTERAA_PROJECT}-data"
```

### 2. 构建并发布

把最后一条命令返回的 32 位十六进制命名空间 ID 填入下方变量。每次换终端都要重新设置 `BETTERAA_PROJECT` 和 `BETTERAA_KV_ID`。自部署时务必核对自己的项目名，未指定时构建脚本会使用原项目名 `betteraa`。

```sh
export BETTERAA_KV_ID='替换成你的 KV 命名空间 ID'
npm test &&
npm run build:pages &&
npx wrangler@4 deploy --config .cloudflare/refresh.json &&
(cd .cloudflare && npx wrangler@4 pages deploy pages --project-name "$BETTERAA_PROJECT" --branch GPT)
```

`build:pages` 生成 `.cloudflare/wrangler.json` 和 `.cloudflare/refresh.json`，两边都将同一份 KV 绑定为 `AA_DATA`。缺少 ID 时会写入 `LOCAL_ONLY`，仅供本地构建。生成文件会在下次构建时重写。账号令牌和本地配置不要提交到 GitHub。

### 3. 验证

打开 Wrangler 返回的正式域名。也可以在同一终端执行以下命令，检查数据来源、时间、版本和记录数。

```sh
SITE="https://${BETTERAA_PROJECT}.pages.dev"
curl -fsSI "$SITE/models.json" | grep -i x-betteraa-source
curl -fsS "$SITE/models.json" | node -e '
  const d = JSON.parse(require("fs").readFileSync(0, "utf8"));
  console.log(d.updated, d.sync, d.version, d.models.length)
'
```

新建 KV 在首次定时采集前为空，`build / stale` 表示正在读内置快照。采集成功并传播后应显示 `kv / current`。在 Cloudflare 控制台查看 `<项目名>-daily` 的 Cron Trigger 是否为 `0 0,1,4 * * *`（UTC）。

## 维护与故障排查

**日常更新。** 北京时间每天 08:00 采集，09:00、12:00 检查当天是否更新成功，成功就跳过。上游版本不一致、记录数骤降或关键字段缺失时保留最近一次成功数据。KV 的 `latest` 存最新快照，`history/YYYY-MM-DD` 保留 31 天。08:15 后仍没有当日数据会标为 `stale`。点计价面板顶部的时间可以重新读取快照，这个操作不会启动采集。

**只更新前端。** 先提交或备份自己的修改，拉取所维护分支的最新代码。重新设置上面的两个环境变量，检查使用的账号和 KV。直接上传模式下，推送 GitHub 不会自动发布。

```sh
npm ci && npm test && npm run build:pages &&
(cd .cloudflare && npx wrangler@4 pages deploy pages --project-name "$BETTERAA_PROJECT" --branch GPT)
```

**修改采集或定时规则。** 采集解析在 `worker/index.js`，定时写入在 `cloudflare/refresh.js`，Cron 配置在 `scripts/build-pages.mjs`。运行测试和构建后执行 `npx wrangler@4 deploy --config .cloudflare/refresh.json`。若上游页面结构变化，也要检查本地同步脚本 `scripts/sync.py`。

| 现象 | 先查什么 |
| --- | --- |
| 长期显示 `build` | 检查 Pages 的 `AA_DATA` 和 Worker 是否指向同一 KV，确认有 `latest`，并检查构建目录中的 `_worker.js` 与 `_routes.json`。 |
| 显示 `kv` 但持续 `stale` | 在 Worker 的运行日志里查看最近一次 Cron。`index_mismatch` 表示两个来源版本不一致，`incomplete_board` 表示完整性检查失败。保留旧数据，先检查上游再修解析器。 |
| 网页更新后异常 | 在 Pages 的 Deployments 中选择上一次正常的生产部署回滚。Pages 回滚不会回滚 KV 或定时 Worker，采集问题需单独处理。 |
| 图空了或导入失败 | 检查未覆盖策略、费用对数轴、档位和筛选条件。可点「恢复全量 API 原价」。型号和档位需匹配当前目录，旧示例可能需要随榜单更新。 |
| 更新本地快照后测试数字变化 | 部分验收用例依赖仓库内快照。先核对版本、型号和预期结果，再决定是否更新测试基准。日常线上同步无需提交快照。 |

前端入口为 `index.html` 和 `src/helium.js`，样式见 `src/helium.css`、`src/integration.css`，计价和配置见 `src/billing/`。`cloudflare/pages.js` 负责只读接口。主画布沿用 [Helium V2](https://github.com/MuChengZJU/BetterAA/tree/Helium)，计价与配置整合自 [Kimi](https://github.com/MuChengZJU/BetterAA/tree/Kimi)。

## 数据来源

数据来自 Artificial Analysis 的[公开榜单](https://artificialanalysis.ai/leaderboards/models)、[智能指数评测](https://artificialanalysis.ai/evaluations/artificial-analysis-intelligence-index)及型号详情页。`cost` 为美元/任务，`time` 为秒/任务，JSON 视图中的 `maxTime` 使用分钟。单任务评测费用、整套评测总价和每百万 Token 报价含义不同。实际工作负载可能与评测相差很大。

BetterAA 是独立项目，与 Artificial Analysis 及各模型厂商无隶属关系。数据和品牌标识归相应权利人所有。自部署、采集和再分发前请核对来源网站的使用条款。
