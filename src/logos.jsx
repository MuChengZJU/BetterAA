import React, { useEffect, useState } from "react";
import { colorFor } from "./brands";
import { logoSrc, logoDataMap } from "./logoAssets";

export const logos = new Proxy(logoDataMap, {
  get(target, key) {
    const map = {
      GPT: "openai.svg",
      Claude: "anthropic.svg",
      Gemini: "google.svg",
      Muse: "meta.svg",
      Kimi: "kimi.jpg",
      DeepSeek: "deepseek.svg",
      Qwen: "alibaba.svg",
      Grok: "spacexai.svg",
      GLM: "zai.svg",
      Mistral: "mistral.svg",
    };
    return target[map[key]] || null;
  },
});

export function Logo({ family, provider, model, size = 22, className = "" }) {
  const item =
    model && typeof model === "object"
      ? model
      : { family: family || (typeof model === "string" ? model : undefined), provider };
  const src = logoSrc(item);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  const label = item.family || item.provider || "模型";
  const style = { width: size, height: size, flexBasis: size };
  if (!src || failed) {
    return (
      <span
        className={"brand-fallback " + className}
        style={{
          ...style,
          fontSize: Math.max(9, Math.round(size * 0.45)),
          color: colorFor(item),
        }}
        aria-hidden="true"
      >
        {label.slice(0, 1).toUpperCase()}
      </span>
    );
  }
  return (
    <img
      className={"brand-logo " + className}
      style={style}
      src={src}
      alt=""
      loading="lazy"
      draggable="false"
      onError={() => setFailed(true)}
    />
  );
}
