import React from "react";
import gpt from "@lobehub/icons-static-svg/icons/openai.svg?raw";
import claude from "@lobehub/icons-static-svg/icons/claude-color.svg";
import gemini from "@lobehub/icons-static-svg/icons/gemini-color.svg";
import muse from "@lobehub/icons-static-svg/icons/meta-color.svg";
import deep from "@lobehub/icons-static-svg/icons/deepseek-color.svg";
import kimi from "@lobehub/icons-static-svg/icons/kimi-color.svg";
import mini from "@lobehub/icons-static-svg/icons/minimax-color.svg";
import qwen from "@lobehub/icons-static-svg/icons/qwen-color.svg";
import grok from "@lobehub/icons-static-svg/icons/grok.svg";
import glm from "@lobehub/icons-static-svg/icons/zai.svg";
import mistral from "@lobehub/icons-static-svg/icons/mistral-color.svg";
import tencent from "@lobehub/icons-static-svg/icons/tencent-color.svg";
import cohere from "@lobehub/icons-static-svg/icons/cohere-color.svg";
import nvidia from "@lobehub/icons-static-svg/icons/nvidia-color.svg";
import step from "@lobehub/icons-static-svg/icons/stepfun-color.svg";
import ernie from "@lobehub/icons-static-svg/icons/baidu-color.svg";
import solar from "@lobehub/icons-static-svg/icons/upstage-color.svg";
import mimo from "@lobehub/icons-static-svg/icons/xiaomimimo.svg";
export const logos = {
  GPT:
    "data:image/svg+xml," +
    encodeURIComponent(gpt.replace("currentColor", "#079978")),
  Claude: claude,
  Gemini: gemini,
  Muse: muse,
  DeepSeek: deep,
  Kimi: kimi,
  MiniMax: mini,
  Qwen: qwen,
  Grok: grok,
  GLM: glm,
  Mistral: mistral,
  Tencent: tencent,
  Command: cohere,
  North: cohere,
  Nemotron: nvidia,
  Step: step,
  ERNIE: ernie,
  Solar: solar,
  MiMo: mimo,
};
export function Logo({ family }) {
  return logos[family] ? (
    <img className="logo" alt="" src={logos[family]} />
  ) : (
    <b className="logo">{family[0]}</b>
  );
}
