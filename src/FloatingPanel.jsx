import React, { useEffect, useRef, useState } from "react";
import { GripHorizontal, Minimize2, RotateCcw, X, Maximize2 } from "lucide-react";

const POS_KEY = "betteraa.panelPositions.v1";

function readSavedPositions() {
  try {
    return JSON.parse(localStorage.getItem(POS_KEY) || "{}") || {};
  } catch {
    return {};
  }
}

function savePosition(key, pos) {
  try {
    const all = readSavedPositions();
    if (pos) all[key] = pos;
    else delete all[key];
    localStorage.setItem(POS_KEY, JSON.stringify(all));
  } catch {
    // Storage may be disabled; layout still works in memory.
  }
}

function overlapArea(a, b) {
  const w = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const h = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return w * h;
}

function choosePosition(preferred, width, height) {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const w = Math.min(width, W - 24);
  const h = Math.min(height || 540, H - 100);
  const clampPos = (p) => ({
    x: Math.max(12, Math.min(W - w - 12, Math.round(p.x))),
    y: Math.max(72, Math.min(H - h - 24, Math.round(p.y))),
  });
  const tlRect = document.querySelector('[data-obstacle="topLeft"]')?.getBoundingClientRect();
  const trRect = document.querySelector('[data-obstacle="topRightDock"]')?.getBoundingClientRect();
  const leftY = tlRect ? Math.round(tlRect.bottom + 12) : 118;
  const rightY = trRect ? Math.round(trRect.bottom + 12) : 78;
  const candidates = [
    clampPos(preferred),
    clampPos({ x: W - w - 18, y: rightY }),
    clampPos({ x: 18, y: leftY }),
    clampPos({ x: W - w - 18, y: Math.max(rightY, H - h - 86) }),
    clampPos({ x: 18, y: Math.max(leftY, H - h - 86) }),
    clampPos({ x: W * 0.25 - w / 2, y: H * 0.48 - h / 2 }),
    clampPos({ x: W * 0.7 - w / 2, y: H * 0.52 - h / 2 }),
  ];
  const fixed = [...document.querySelectorAll("[data-obstacle]")]
    .filter((el) => !el.closest(".float-panel") && el.getAttribute("data-obstacle") !== "legend")
    .map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height };
    });
  const openPanels = [...document.querySelectorAll(".float-panel")].map((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  });
  const dots = [...document.querySelectorAll("#scatter .scatter-point > circle:last-of-type")].map((c) => {
    const r = c.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  const seen = new Set();
  let best = null;
  candidates.forEach((p, idx) => {
    const key = `${p.x}:${p.y}`;
    if (seen.has(key)) return;
    seen.add(key);
    const rect = { ...p, w, h };
    const panelOverlap = [...fixed, ...openPanels].reduce((sum, b) => sum + overlapArea(rect, b), 0);
    let hits = 0;
    for (const d of dots) if (d.x > p.x && d.x < p.x + w && d.y > p.y && d.y < p.y + h) hits++;
    const dist = Math.hypot(p.x - preferred.x, p.y - preferred.y);
    const score = panelOverlap * 3 + hits * 18000 + dist * 0.03 + idx * 40;
    if (!best || score < best.score) best = { ...p, score };
  });
  return best || clampPos(preferred);
}

export function FloatingPanel({
  panelKey,
  title,
  subtitle,
  icon: Icon,
  onClose,
  mobile,
  detent = "half",
  setDetent,
  preferred = { x: 24, y: 90 },
  defaultHeight = 540,
  width = 380,
  className = "",
  footer,
  children,
  onGeometryChange,
  actions,
}) {
  const rootRef = useRef(null);
  const closeRef = useRef(null);
  const dragRef = useRef(null);
  const sheetDrag = useRef(null);
  const dirtyRef = useRef(false);
  const [pos, setPos] = useState(() => {
    if (mobile) return null;
    const saved = readSavedPositions()[panelKey];
    if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
      return {
        x: Math.max(8, Math.min(window.innerWidth - 120, saved.x)),
        y: Math.max(66, Math.min(window.innerHeight - 80, saved.y)),
      };
    }
    return choosePosition(preferred, width, defaultHeight);
  });

  useEffect(() => {
    if (!mobile) {
      const prev = document.activeElement;
      const t = setTimeout(() => closeRef.current?.focus({ preventScroll: true }), 20);
      return () => {
        clearTimeout(t);
        if (prev && prev.isConnected) prev.focus?.({ preventScroll: true });
      };
    }
  }, [mobile]);

  useEffect(() => {
    if (!mobile && !dirtyRef.current) {
      const next = choosePosition(preferred, width, defaultHeight);
      setPos(next);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preferred.x, preferred.y]);

  const startDrag = (e) => {
    if (mobile || e.target.closest("button, input, select, textarea, a")) return;
    const start = { cx: e.clientX, cy: e.clientY, x: pos.x, y: pos.y };
    dragRef.current = start;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* noop */ }
  };

  const moveDrag = (e) => {
    if (!dragRef.current || mobile) return;
    dirtyRef.current = true;
    const w = rootRef.current?.offsetWidth || width;
    const h = rootRef.current?.offsetHeight || defaultHeight;
    setPos({
      x: Math.max(8, Math.min(window.innerWidth - w - 8, dragRef.current.x + e.clientX - dragRef.current.cx)),
      y: Math.max(64, Math.min(window.innerHeight - h - 12, dragRef.current.y + e.clientY - dragRef.current.cy)),
    });
  };

  const endDrag = (e) => {
    if (!dragRef.current || mobile) return;
    dragRef.current = null;
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* noop */ }
    const w = rootRef.current?.offsetWidth || width;
    const h = rootRef.current?.offsetHeight || defaultHeight;
    let x = pos.x;
    if (x < 48) x = 12;
    else if (x + w > window.innerWidth - 48) x = window.innerWidth - w - 12;
    const snapped = { x: Math.max(8, Math.min(window.innerWidth - w - 8, Math.round(x))), y: Math.round(pos.y) };
    setPos(snapped);
    savePosition(panelKey, snapped);
    onGeometryChange?.();
  };

  const resetPosition = () => {
    dirtyRef.current = false;
    savePosition(panelKey, null);
    setPos(choosePosition(preferred, width, defaultHeight));
    onGeometryChange?.();
  };

  if (mobile) {
    return (
      <section
        ref={rootRef}
        className={`mobile-sheet detent-${detent} ${className}`}
        data-obstacle="sheet"
        role="dialog"
        aria-label={title}
        style={{ "--sheet-h": detent === "peek" ? "176px" : detent === "full" ? "calc(84dvh - 66px)" : "48dvh" }}
      >
        <div className="sheet-top">
          <button
            className="sheet-handle-btn"
            aria-label="拖动或切换抽屉高度"
            onPointerDown={(e) => { sheetDrag.current = { y: e.clientY }; e.currentTarget.setPointerCapture?.(e.pointerId); }}
            onPointerUp={(e) => {
              if (!sheetDrag.current) return;
              const dy = e.clientY - sheetDrag.current.y;
              sheetDrag.current = null;
              if (dy < -45) setDetent(detent === "full" ? "full" : "full");
              else if (dy > 45) {
                if (detent === "full") setDetent("half");
                else if (detent === "half" && panelKey !== "detail") setDetent("peek");
                else onClose();
              }
            }}
          >
            <span />
          </button>
          <div className="sheet-heading">
            {Icon && <Icon size={18} />}
            <b>{title}</b>
          </div>
          <div className="sheet-detents">
            {detent !== "full" && <button onClick={() => setDetent("full")} aria-label="展开抽屉">全屏</button>}
            {detent !== "half" && detent !== "peek" && <button onClick={() => setDetent("half")}>半屏</button>}
            {detent === "peek" && <button onClick={() => setDetent("half")}>半屏</button>}
          </div>
          <button ref={closeRef} className="icon-btn close-sheet" title="关闭" aria-label="关闭面板" onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        {subtitle && <div className="sheet-subtitle">{subtitle}</div>}
        <div className="float-body">{children}</div>
        {footer && <div className="float-footer">{footer}</div>}
      </section>
    );
  }

  return (
    <section
      ref={rootRef}
      className={`float-panel ${className}`}
      data-obstacle={panelKey}
      role="dialog"
      aria-label={title}
      style={{
        left: pos?.x ?? 24,
        top: pos?.y ?? 90,
        width: `min(${width}px, calc(100vw - 24px))`,
        maxHeight: `calc(100dvh - ${Math.max(90, (pos?.y || 90) + 18)}px)`,
      }}
    >
      <header className="float-head" onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag}>
        <div className="float-title-wrap">
          {Icon && <span className="float-icon"><Icon size={17} /></span>}
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
        </div>
        <div className="float-head-actions">
          {actions}
          <button className="icon-btn subtle" title="复位面板位置" aria-label="复位面板位置" onClick={resetPosition}>
            <RotateCcw size={15} />
          </button>
          <button ref={closeRef} className="icon-btn" title="关闭" aria-label="关闭面板" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
      </header>
      <div className="float-body">{children}</div>
      {footer && <div className="float-footer">{footer}</div>}
    </section>
  );
}

export function SwitchRow({ checked, onChange, label, hint, disabled = false }) {
  return (
    <div className="switch-row">
      <div className="switch-copy">
        <b>{label}</b>
        {hint && <small>{hint}</small>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        className={"switch-pill" + (checked ? " on" : "")}
        onClick={() => onChange(!checked)}
      >
        <span />
      </button>
    </div>
  );
}
