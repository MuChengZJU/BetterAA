import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { Chart } from "./Chart";
import { Logo } from "./logos";
import {
  initial,
  analyze,
  axes,
  effort,
  fmt,
  money,
  uniq,
  toggle,
  efforts,
  configure,
} from "./core";
import {
  ChartScatter,
  ListOrdered,
  Bookmark,
  Sun,
  Moon,
  Sparkles,
  Info,
  ListFilter,
  Download,
  ChartNoAxesColumn,
  ChevronDown,
  Search,
  X,
  ExternalLink,
  Check,
  ArrowUpDown,
  Copy,
  Trash2,
  ArrowUpRight,
  RefreshCw,
  ImageDown,
  FileSpreadsheet,
  Link2,
  ChevronRight,
} from "lucide-react";
import "@fontsource-variable/inter/index.css";
import "./style.css";

const title = {
  filters: "筛选模型",
  settings: "图表设置",
  info: "数据与计算口径",
  save: "保存视图",
  saved: "已保存的视图",
  export: "导出与分享",
  ai: "AI 助手",
  detail: "配置详情",
};
function download(name, type, data) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function exportSvg() {
  const svg = document.querySelector("#scatter"),
    clone = svg.cloneNode(true),
    style = getComputedStyle(svg);
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.style.backgroundColor = style.getPropertyValue("--surface");
  const xml = new XMLSerializer()
    .serializeToString(clone)
    .replace(/var\((--\w+)\)/g, (_, v) => style.getPropertyValue(v));
  download("AA-Lens.svg", "image/svg+xml", xml);
}
function csv(models) {
  const rows = [
    [
      "模型",
      "厂商",
      "系列",
      "型号",
      "思考档位",
      "智能指数",
      "单任务费用 USD",
      "单任务耗时 秒",
      "单任务输入 Token",
      "单任务输出 Token",
      "思考 Token",
      "回答 Token",
      "评测总费用 USD",
    ],
    ...models.map((m) => [
      m.name,
      m.provider,
      m.family,
      m.model,
      m.effort,
      m.score,
      m.cost,
      m.time,
      m.inputTokens,
      m.tokens?.output,
      m.tokens?.reasoning,
      m.tokens?.answer,
      m.evalCost,
    ]),
  ];
  download(
    "AA-Lens.csv",
    "text/csv",
    "\uFEFF" +
      rows
        .map((row) =>
          row
            .map(
              (v) =>
                '"' +
                (typeof v === "string" && /^[=+@-]/.test(v) ? "'" : "") +
                String(v ?? "").replaceAll('"', '""') +
                '"',
            )
            .join(","),
        )
        .join("\r\n"),
  );
}
function Switch({ checked, onClick, children }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      className="toggleRow"
      onClick={onClick}
    >
      {children}
      <span className={"switch " + (checked ? "on" : "")} />
    </button>
  );
}
function Modal({ panel, close, children }) {
  const ref = useRef();
  useEffect(() => {
    const d = ref.current;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="sheet">
        <header>
          <h2>
            {panel === "ai" && <Sparkles className="blue" />}
            {title[panel]}
          </h2>
          <button className="icon" title="关闭" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
function Filters({ s, set, models, close }) {
  const [d, update] = useState(s),
    [q, search] = useState("");
  const patch = (o) => update({ ...d, ...o });
  const families = uniq(models.map((m) => m.family)),
    available = models.filter(
      (m) => !d.families.length || d.families.includes(m.family),
    );
  const choices = uniq(available.map((m) => m.model)).filter((n) =>
    n.toLowerCase().includes(q.toLowerCase()),
  );
  const reset = {
    families: [],
    efforts: [],
    models: [],
    hidden: [],
    minScore: "",
    maxCost: "",
    maxTime: "",
    query: "",
    open: false,
    only: false,
  };
  return (
    <>
      <div className="body">
        <h3>
          模型系列 <small>可多选，留空表示全部</small>
        </h3>
        <div className="chips">
          {families.map((f) => (
            <button
              className={d.families.includes(f) ? "chosen" : ""}
              key={f}
              onClick={() => {
                const next = toggle(d.families, f);
                patch({
                  families: next,
                  hidden: [],
                  models: d.models.filter(
                    (n) =>
                      !next.length ||
                      models.some(
                        (m) => m.model === n && next.includes(m.family),
                      ),
                  ),
                });
              }}
            >
              <Logo family={f} />
              {f}
            </button>
          ))}
        </div>
        <h3>
          具体型号 <small>{d.models.length || "全部"}</small>
        </h3>
        <SearchBox value={q} change={search} placeholder="搜索型号" />
        <div className="modelChecks">
          {choices.map((n) => (
            <label key={n}>
              <input
                type="checkbox"
                checked={d.models.includes(n)}
                onChange={() =>
                  patch({ models: toggle(d.models, n), hidden: [] })
                }
              />
              {n}
            </label>
          ))}
          {!choices.length && "未找到型号"}
        </div>
        <h3>思考强度</h3>
        <div className="chips">
          {uniq([...Object.keys(efforts), ...models.map((m) => m.effort)])
            .filter((k) => models.some((m) => m.effort === k))
            .map((k) => (
              <button
                key={k}
                className={d.efforts.includes(k) ? "chosen" : ""}
                onClick={() => patch({ efforts: toggle(d.efforts, k) })}
              >
                {efforts[k] || k}
              </button>
            ))}
        </div>
        <div className="limits">
          {[
            ["minScore", "最低指数"],
            ["maxCost", "费用上限 ($)"],
            ["maxTime", "耗时上限 (分)"],
          ].map(([k, v]) => (
            <label key={k}>
              {v}
              <input
                type="number"
                min="0"
                value={d[k]}
                step="any"
                placeholder="不限"
                onChange={(e) => patch({ [k]: e.target.value })}
              />
            </label>
          ))}
        </div>
        <Switch checked={d.open} onClick={() => patch({ open: !d.open })}>
          仅开放权重
        </Switch>
        <Switch checked={d.only} onClick={() => patch({ only: !d.only })}>
          仅帕累托前沿
        </Switch>
        {(d.query || d.hidden.length > 0) && (
          <p>已叠加搜索或图例筛选，重置可清除。</p>
        )}
      </div>
      <footer>
        <button
          className="btn"
          onClick={() => {
            patch(reset);
            search("");
          }}
        >
          重置
        </button>
        <button
          className="btn primary"
          onClick={() => {
            set(d);
            close();
          }}
        >
          查看 {analyze(models, d).ranked.length} 条配置
        </button>
      </footer>
    </>
  );
}
function SearchBox({ value, change, placeholder = "搜索模型…" }) {
  return (
    <label className="search">
      <Search />
      <input
        type="text"
        value={value}
        onChange={(e) => change(e.target.value)}
        placeholder={placeholder}
      />
      {value && (
        <button aria-label="清空搜索" onClick={() => change("")}>
          <X />
        </button>
      )}
    </label>
  );
}
function Settings({ s, set }) {
  return (
    <div className="body">
      {["line", "labels"].map((k, i) => (
        <React.Fragment key={k}>
          <h3>{i ? "标签密度" : "前沿线样式"}</h3>
          <div className="chips">
            {(i
              ? ["智能", "密集", "关闭"]
              : ["虚线", "实线", "点线", "隐藏"]
            ).map((v) => (
              <button
                key={v}
                className={s[k] === v ? "chosen" : ""}
                onClick={() => set({ [k]: v })}
              >
                {v}
              </button>
            ))}
          </div>
        </React.Fragment>
      ))}
      <h3>
        连线不透明度 <small>{s.opacity}%</small>
      </h3>
      <input
        type="range"
        min="5"
        max="100"
        value={s.opacity}
        onChange={(e) => set({ opacity: +e.target.value })}
      />
      <Switch
        checked={s.connections}
        onClick={() => set({ connections: !s.connections })}
      >
        连接同型号的不同档位
      </Switch>
      <Switch checked={s.only} onClick={() => set({ only: !s.only })}>
        仅显示前沿配置
      </Switch>
      <p>
        按横坐标连接同型号配置。智能标签优先展示前沿和不同型号，密集模式保留更多档位。
      </p>
    </div>
  );
}
function Assistant({ models, s, analysis, set, close, copy }) {
  const [q, write] = useState(""),
    [error, fail] = useState("");
  const all = analysis.ranked,
    top = all.reduce((a, b) => (a?.score >= b.score ? a : b), null);
  const cheap = all
    .filter((m) => m.cost > 0 && m.score >= top.score * 0.9)
    .sort((a, b) => a.cost - b.cost)[0];
  const prompt =
    "请分析 AA 模型配置，按我的目标推荐选择并解释权衡。请最后单独输出可粘贴的 JSON 视图。当前配置为 " +
    JSON.stringify(s) +
    "。x/y 选不同的 cost、time、score；families、models、efforts 数组用原值，空数组为全部；maxCost 单位美元，maxTime 单位分钟，minScore 为最低分，空字符串不限。only 表示只看前沿。数据列依次为系列、型号、档位、分数、美元、秒，null 为缺失。\n" +
    JSON.stringify(
      all.map((m) => [m.family, m.model, m.effort, m.score, m.cost, m.time]),
    );
  return (
    <div className="body">
      <h3>当前视图 · 本地分析</h3>
      {top ? (
        <div className="insight">
          {top.model} ({effort(top)}) 以 <b>{fmt("score", top.score)}</b>{" "}
          分领先。
          {cheap && (
            <>
              达到最高分 90% 的配置中，正费用最低的是 {cheap.model} (
              {effort(cheap)})，每任务 <b>{money(cheap.cost)}</b>，耗时{" "}
              {fmt("time", cheap.time)}。
            </>
          )}
        </div>
      ) : (
        <p>没有符合条件的配置。</p>
      )}
      <h3>快速配置</h3>
      <p>
        用本地规则匹配系列、型号、档位、费用上限、耗时上限和最低分。新配置从默认视图开始。
      </p>
      <div className="chips">
        {[
          "GPT 和 Claude，High",
          "费用不超过 $1，得分至少 40",
          "Gemini 耗时 10 分钟以内",
          "只看帕累托前沿",
        ].map((x) => (
          <button key={x} onClick={() => write(x)}>
            {x}
          </button>
        ))}
      </div>
      <textarea
        rows="4"
        value={q}
        onChange={(e) => write(e.target.value)}
        placeholder="输入条件，或粘贴 AI 返回的视图 JSON"
      />
      {error && <p role="alert">{error}</p>}
      <button
        disabled={!q.trim()}
        className="btn primary block"
        onClick={() => {
          try {
            set(configure(q, models));
            close();
          } catch (e) {
            fail(e.message);
          }
        }}
      >
        应用配置
      </button>
      <h3>交给外部 AI 分析</h3>
      <p>
        复制当前 {all.length} 条数据和配置说明，发给你使用的 AI。把返回的 JSON
        粘贴到上方即可。本站不会自动发送数据。
      </p>
      <button className="btn block" onClick={() => copy(prompt)}>
        <Copy />
        复制分析提示词和数据
      </button>
    </div>
  );
}
function Ranking({ s, set, analysis, active, hover, detail, table, reset }) {
  const { ranked, edge } = analysis;
  const scroll = useRef(null);
  useEffect(() => {
    scroll.current.scrollTop = 0;
  }, [s]);
  useEffect(() => {
    if (active && !scroll.current.matches(":hover")) {
      const box = scroll.current,
        row = box.querySelector(".highlight");
      if (!row) return;
      if (
        row.offsetTop < box.scrollTop ||
        row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight
      )
        box.scrollTop =
          row.offsetTop - box.clientHeight / 2 + row.offsetHeight / 2;
    }
  }, [active]);
  return (
    <section className={"rank card " + (table ? "table" : "")}>
      <div className="rankTitle">
        <h2>
          <ChartNoAxesColumn className="blue" strokeWidth={2.7} />
          {table ? "全部配置" : "模型排名"}
        </h2>
        <label className="sort">
          <select
            aria-label="排名依据"
            value={s.sort}
            onChange={(e) => set({ sort: e.target.value })}
          >
            {Object.entries(axes).map(([k, v]) => (
              <option value={k} key={k}>
                {v}
              </option>
            ))}
          </select>
          <ChevronDown />
        </label>
      </div>
      <SearchBox value={s.query} change={(query) => set({ query })} />
      {table && (
        <div className="row headrow">
          <span>#</span>
          <span>模型 / 思考强度</span>
          {["score", "cost", "time"].map((k) => (
            <button
              key={k}
              className={s.sort === k ? "blue" : ""}
              onClick={() => set({ sort: k })}
            >
              {axes[k]}
              <ArrowUpDown />
            </button>
          ))}
          <span className="extra">开放权重</span>
        </div>
      )}
      <div className="rows" ref={scroll} onMouseLeave={() => hover(null)}>
        {ranked.map((m, i) => (
          <button
            key={m.id}
            className={"row " + (active === m.id ? "highlight" : "")}
            onMouseEnter={() => hover(m.id)}
            onFocus={() => hover(m.id)}
            onBlur={() => hover(null)}
            onClick={() => detail(m)}
          >
            <span className="number">{i + 1}</span>
            <div className="name">
              <Logo family={m.family} />
              <div>
                <strong>{m.model}</strong>
                <div className="sub">
                  <span>{effort(m)}</span>
                  {!table && (
                    <>
                      {" "}
                      <i />{" "}
                      {s.sort === "cost"
                        ? fmt("score", m.score) + " 分"
                        : money(m.cost)}
                    </>
                  )}
                  {table && edge.includes(m) && <small>前沿</small>}
                </div>
              </div>
            </div>
            {(table ? ["score", "cost", "time"] : [s.sort]).map((k) => (
              <b className={s.sort === k ? "sorted" : ""} key={k}>
                {fmt(k, m[k])}
              </b>
            ))}
            {table && <span className="extra">{m.open ? "是" : "否"}</span>}
          </button>
        ))}
        {!ranked.length && (
          <div className="empty">
            没有符合条件的模型<button onClick={reset}>清空筛选</button>
          </div>
        )}
      </div>
      <div className="rankEnd">
        共 {ranked.length} 条配置
        <span>
          {s.sort === "score"
            ? "得分从高到低"
            : s.sort === "cost"
              ? "费用从低到高"
              : "耗时从短到长"}
        </span>
      </div>
    </section>
  );
}
function syncLabel(data) {
  const label =
    data.sync === "stale"
      ? "更新失败，快照"
      : data.sync === "refreshing"
        ? "更新中，快照"
        : "更新于";
  const date = new Date(Date.parse(data.updated) + 28800000)
    .toISOString()
    .slice(0, 10)
    .replaceAll("-", ".");
  return label + " " + date;
}
function DataInfo({ data, analysis }) {
  return (
    <div className="body">
      <h3>Artificial Analysis Intelligence Index v{data.version}</h3>
      <p>
        同步于 {new Date(data.updated).toLocaleString("zh-CN")}
        。公开榜单首屏数据中，{data.total} 条配置有 {data.models.length}{" "}
        条具备本版智能指数。
        {window.aaSnapshot
          ? "当前使用离线快照。"
          : data.schedule === "daily-utc-0"
            ? "每天北京时间 08:00 自动抓取，失败后于 09:00 和 12:00 重试。数据未更新时展示上次成功的快照。"
            : "按北京时间每天首次访问时更新，页面保持打开也会跨天检查。失败时保留已验证的快照，一小时后可重试。"}
      </p>
      <p>
        费用为当前价格下加权的单任务美元开销。耗时是各项评测的任务耗时中位数按指数权重加权的结果。可用时补充单任务输入、输出
        Token 和整套评测总费用。未标明强度的配置保留推理类型。
      </p>
      <h3>如何读图</h3>
      <p>
        智能指数越高越好，费用和耗时越低越好。如果没有其他配置在两项上都不差且至少一项更优，该点就在前沿。前沿随筛选与坐标轴变化，连线用于指引阅读。
      </p>
      <p>
        当前 {analysis.excluded}{" "}
        条配置因缺少轴数据或对数轴不接受零值而未绘制。关闭对数刻度可查看零费用点。点按图例可隐藏系列，点击图中任一点或榜单行可读详情。
      </p>
      <a href={data.source} target="_blank" rel="noreferrer">
        原始榜单 <ExternalLink />
      </a>
      　
      <a href={data.index} target="_blank" rel="noreferrer">
        评测说明 <ExternalLink />
      </a>
      <p>AA Lens 为独立查看器，与 Artificial Analysis 无隶属关系。</p>
    </div>
  );
}
function Detail({ m, analysis, models, detail }) {
  const siblings = models.filter((t) => t.model === m.model);
  return (
    <div className="body">
      <h2>
        <Logo family={m.family} />
        {m.name}
      </h2>
      <p>
        {m.provider} · {m.open ? "开放权重" : "闭源"} ·{" "}
        {analysis.edge.some((p) => p.id === m.id)
          ? "当前前沿"
          : analysis.points.some((p) => p.id === m.id)
            ? "未在前沿"
            : "未在当前图中"}
      </p>
      {Object.keys(axes).map((k) => (
        <div key={k} className="stat">
          {axes[k]}
          <b>{fmt(k, m[k])}</b>
        </div>
      ))}
      <div className="stat">
        单任务输入 Token
        <b>
          {m.inputTokens != null
            ? Math.round(m.inputTokens).toLocaleString()
            : "—"}
        </b>
      </div>
      <div className="stat">
        单任务输出 Token
        <b>{m.tokens ? Math.round(m.tokens.output).toLocaleString() : "—"}</b>
      </div>
      {m.tokens && (
        <div className="stat">
          其中思考 / 回答 Token
          <b>
            {[m.tokens.reasoning, m.tokens.answer]
              .map((x) =>
                Number.isFinite(x) ? Math.round(x).toLocaleString() : "—",
              )
              .join(" / ")}
          </b>
        </div>
      )}
      <div className="stat">
        评测总费用<b>{money(m.evalCost)}</b>
      </div>
      <div className="stat">
        输入 / 输出每百万 Token
        <b>
          {money(m.inputPrice)} / {money(m.outputPrice)}
        </b>
      </div>
      {siblings.length > 1 && (
        <>
          <h3>同型号全部档位</h3>
          {siblings.map((t) => (
            <button
              className={"sibling " + (t.id === m.id ? "blue" : "")}
              key={t.id}
              onClick={() => detail(t)}
            >
              <span>{effort(t)}</span>
              <span>{fmt("score", t.score)} 分</span>
              <span>{money(t.cost)}</span>
              <span>{fmt("time", t.time)}</span>
              <ChevronRight />
            </button>
          ))}
        </>
      )}
      <p>“—” 表示当前公开快照缺少明细。</p>
      <a
        href={
          "https://artificialanalysis.ai/models/" + encodeURIComponent(m.slug)
        }
        target="_blank"
        rel="noreferrer"
      >
        在 AA 查看型号 <ArrowUpRight />
      </a>
    </div>
  );
}

function App({ data }) {
  const { models } = data;
  const fromHash = () => {
    try {
      return configure(decodeURIComponent(location.hash.slice(1)), models);
    } catch {
      return initial;
    }
  };
  const [s, change] = useState(fromHash);
  useEffect(() => {
    const update = () => change(fromHash());
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, [models]);
  const [table, tab] = useState(false),
    [panel, open] = useState(""),
    [model, choose] = useState(),
    [active, hover] = useState(null),
    [full, expand] = useState(false);
  const [name, rename] = useState(""),
    [saved, save] = useState(() => JSON.parse(localStorage.lenses || "[]")),
    [dark, theme] = useState(localStorage.theme === "dark"),
    [toast, notify] = useState("");
  const analysis = React.useMemo(() => analyze(models, s), [s]);
  const set = (patch) => {
    change({ ...s, ...patch });
    hover(null);
  };
  const reset = () => set(initial);
  const close = () => {
    open("");
    hover(null);
  };
  const detail = (m) => {
    choose(m);
    open("detail");
  };
  const copy = async (str) => {
    try {
      await navigator.clipboard.writeText(str);
      notify("已复制到剪贴板");
    } catch {
      window.prompt("请复制以下内容", str);
    }
  };
  const persist = (v) => {
    localStorage.lenses = JSON.stringify(v);
    save(v);
  };
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    localStorage.theme = dark ? "dark" : "light";
  }, [dark]);
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => notify(""), 2100);
      return () => clearTimeout(t);
    }
  }, [toast]);
  useEffect(() => {
    const esc = (e) => {
      if (e.key === "Escape" && !panel) expand(false);
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [panel]);
  const n = [
    s.families.length,
    s.models.length,
    s.efforts.length,
    s.hidden.length,
    s.minScore !== "",
    s.maxCost !== "",
    s.maxTime !== "",
    s.open,
    s.only,
  ].filter(Boolean).length;
  const props = {
    s,
    set,
    analysis,
    active,
    hover,
    detail,
    open,
    table,
    reset,
    models,
    close,
    copy,
  };
  const message = toast && (
    <div className="toast">
      <Check />
      {toast}
    </div>
  );
  return (
    <>
      <nav>
        <button
          className="brand"
          onClick={() => {
            tab(false);
            reset();
          }}
        >
          <img src="/lens.svg" alt="" />
          AA Lens
        </button>
        <div className="tabs">
          {[
            [ChartScatter, "帕累托图"],
            [ListOrdered, "模型榜单"],
            [Bookmark, "已存视图"],
          ].map(([Icon, t], i) => (
            <button
              key={t}
              onClick={() => (i === 2 ? open("saved") : tab(!!i))}
              className={i === Number(table) ? "selected" : ""}
            >
              <Icon />
              {t}
            </button>
          ))}
        </div>
        <div className="grow" />
        <button className="updated" onClick={() => open("info")}>
          <i />
          {syncLabel(data)}
        </button>
        <div className="sep" />
        <button className="icon" title="切换主题" onClick={() => theme(!dark)}>
          {dark ? <Sun /> : <Moon />}
        </button>
        <button className="btn primary ai" onClick={() => open("ai")}>
          <Sparkles />
          AI 助手
        </button>
      </nav>
      <main>
        <div className="toolbar">
          <div className="intro">
            <div className="heading">
              <h1>{table ? "模型榜单" : "帕累托前沿"}</h1>
              <button
                className="icon"
                title="数据说明"
                onClick={() => open("info")}
              >
                <Info />
              </button>
            </div>
            <div className="summary">
              <b>{table ? analysis.ranked.length : analysis.points.length}</b>{" "}
              个配置<span>·</span>
              <b>{analysis.edge.length}</b> 个前沿点
            </div>
          </div>
          <div className="actions">
            {n > 0 && (
              <button className="icon" title="重置" onClick={reset}>
                <RefreshCw />
              </button>
            )}
            <button
              className={"btn " + (n ? "chosen" : "")}
              onClick={() => open("filters")}
            >
              <ListFilter />
              筛选<span className="wide">模型</span>
              {n > 0 && " (" + n + ")"}
            </button>
            <button
              className="btn"
              title="保存视图"
              onClick={() => open("save")}
            >
              <Bookmark />
              <span className="wide">保存视图</span>
            </button>
            <button className="btn" title="导出" onClick={() => open("export")}>
              <Download />
              <span className="wide">导出</span>
            </button>
          </div>
        </div>
        <div className={"layout " + (table ? "single" : "")}>
          {!table && (
            <Chart {...props} full={full} expand={() => expand(!full)} />
          )}
          <Ranking {...props} />
        </div>
        <div className="foot">
          <button onClick={() => open("info")}>
            Artificial Analysis · v{data.version} · {syncLabel(data)}
            <ArrowUpRight />
          </button>
          {analysis.excluded > 0 && !table && !s.only && (
            <button onClick={() => open("info")}>
              {analysis.excluded} 条配置未绘制 <Info />
            </button>
          )}
        </div>
      </main>
      {panel && (
        <Modal {...{ panel, close }}>
          {panel === "filters" && <Filters {...props} />}
          {panel === "settings" && <Settings {...props} />}
          {panel === "info" && <DataInfo {...{ data, analysis }} />}
          {panel === "detail" && <Detail m={model} {...props} />}
          {panel === "ai" && <Assistant {...props} />}
          {panel === "export" && (
            <div className="body menu">
              {!table && analysis.points.length > 0 && (
                <button onClick={exportSvg}>
                  <ImageDown />
                  保存矢量图 SVG
                </button>
              )}
              <button onClick={() => csv(analysis.ranked)}>
                <FileSpreadsheet />
                下载当前榜单 CSV
              </button>
              <button
                onClick={() =>
                  copy(
                    location.href.split("#")[0] +
                      "#" +
                      encodeURIComponent(JSON.stringify(s)),
                  )
                }
              >
                <Link2 />
                复制视图链接
              </button>
              <button onClick={() => copy(JSON.stringify(s))}>
                <Copy />
                复制视图 JSON
              </button>
            </div>
          )}
          {panel === "save" && (
            <form
              className="body"
              onSubmit={(e) => {
                e.preventDefault();
                if (!name.trim()) return;
                persist([{ name, s }, ...saved]);
                rename("");
                close();
                notify("视图已保存在本机");
              }}
            >
              <input
                autoFocus
                required
                placeholder="视图名称"
                value={name}
                maxLength={45}
                onChange={(e) => rename(e.target.value)}
              />
              <p>保留当前筛选、坐标轴、排名和图表样式，使用最新快照。</p>
              <button className="btn primary block">保存</button>
            </form>
          )}
          {panel === "saved" && (
            <div className="body">
              {!saved.length && (
                <p>暂无视图。点击「保存视图」即可在此设备保留当前选择。</p>
              )}
              {saved.map((v, i) => (
                <div className="saved" key={i}>
                  <button
                    onClick={() => {
                      set(v.s);
                      close();
                    }}
                  >
                    <Bookmark />
                    {v.name}
                  </button>
                  <button
                    className="icon"
                    title="删除"
                    onClick={() => persist(saved.filter((_, j) => j !== i))}
                  >
                    <Trash2 />
                  </button>
                </div>
              ))}
            </div>
          )}
          {message}
        </Modal>
      )}
      {!panel && message}
    </>
  );
}
createRoot(document.getElementById("root")).render(<Loader />);
function Loader() {
  const [data, set] = useState(window.aaSnapshot || null);
  useEffect(() => {
    if (window.aaSnapshot) return;
    let timer;
    let busy = false;
    const update = () => {
      if (busy) return;
      busy = true;
      clearTimeout(timer);
      let delay = 3600000;
      fetch("/models.json", { cache: "no-cache" })
        .then((r) => r.json())
        .then((d) => {
          if (!d.models?.length) throw Error();
          if (d.schedule === "daily-utc-0") {
            // Check shortly after the daily refresh even when the tab stays open.
            const utcDay = Date.now() % 86400000;
            delay =
              d.sync === "stale"
                ? 900000
                : utcDay < 15 * 60000
                  ? 15 * 60000 - utcDay
                  : 86400000 - utcDay + 15 * 60000;
            set(d);
            return;
          }
          const intoDay = (Date.now() + 28800000) % 86400000;
          delay =
            d.sync === "refreshing"
              ? 15000
              : d.sync === "stale"
                ? 3600000
                : 86400000 - intoDay + 10000;
          set(d);
        })
        .catch(() => set((last) => (last ? { ...last, sync: "stale" } : false)))
        .finally(() => {
          busy = false;
          timer = setTimeout(update, delay);
        });
    };
    const visible = () => {
      if (document.visibilityState === "visible") update();
    };
    update();
    document.addEventListener("visibilitychange", visible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", visible);
    };
  }, []);
  if (!data)
    return (
      <div className="empty">
        {data === false ? (
          <button onClick={() => location.reload()}>加载失败，点击重试</button>
        ) : (
          "正在读取 AA 数据…"
        )}
      </div>
    );
  return <App data={data} />;
}
