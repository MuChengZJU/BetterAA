// Extracted verbatim from main:docs/PRD.md (5.2) and official v1 schema/example.
export const PROMPT_TEMPLATE = "请为我生成可直接导入 BetterAA 的 v1 JSON 配置。我会把你的输出粘贴到网页。我的目标、套餐与实付信息如下。\n{{用户目标及主动选择分享的信息}}\n当前 AA 目录和视图如下。\n{{目录与视图}}\n字段规则与格式示例如下。示例价格仅演示格式，不得当成我的数据。\n{{v1字段规则与示例}}\n\n请优先用我主动提供的个人统计校准。若我要求调研，请联网核对三家官方规则和近期社区实测，注明可核对的来源与观测日期。区分聊天端和编程端、型号版本、思考强度、速度、缓存及短期和每周限额。不要把 API 赠金、另外购买的点数或同一共享额度重复计入。只用汇总数据，不向我索要登录凭据、Cookie 或 API Key。\n\n有单型号单档位数据就优先使用，其次用型号数据，只有混合用量时才用套餐整体估值并明确列出覆盖型号。不可把混合额度复制成每个模型各享一整包。若同一未重置窗口内用掉 d 个百分点，对应 A 美元 API 费用，满窗口等值可估为 100×A/d。仅在同口径、可比工作量下月化，注意五小时等短窗口限制。已按实际使用量折算的数值不要再折减利用率。无法可靠换算的型号留空，不要编造。\n\n输出中 monthlyPrice 是本币实付月费，monthlyApiEquivalent 是满额月等值美元，utilization 用 0 到 1 之间的小数且大于 0。也可直接给 costFactor（每 1 美元 API 费用对应的最终本币成本）或给具体档位 taskCost（最终本币/任务）。同一条规则只选一种。usdToCurrency 是 1 美元对应的本币数。各型号名、档位和 ID 必须逐字匹配目录。\n\n把我想看的范围、横纵轴、预算、排序和样式写入 view。纯 API 用 pricing=\"api\"，订阅用满用 \"full\"，个人实际用 \"personal\"。没配套餐的按 API 显示用 unmatched=\"api\"，只看有套餐的用 \"hide\"。没有特别要求时保留当前视图，默认显示未覆盖模型的 API 价。\n\n如缺少必要的个人信息，先集中提问。资料齐全后只输出一个合法 JSON 对象，不加 Markdown 围栏、注释、解释或多余字段。不要把原始记录和凭据放进结果。";

export const profileExample = {
  "version": 1,
  "currency": "CNY",
  "usdToCurrency": 7.2,
  "pricing": "personal",
  "unmatched": "api",
  "plans": [
    {
      "provider": "OpenAI",
      "name": "Pro 100 · 演示",
      "monthlyPrice": 368,
      "utilization": 0.8,
      "coveredModels": [
        "GPT-6.3 Astra",
        "GPT-6 Luna"
      ],
      "monthlyApiEquivalent": 4000,
      "overrides": [
        {
          "model": "GPT-6.3 Astra",
          "monthlyApiEquivalent": 3200
        },
        {
          "model": "GPT-6.3 Astra",
          "effort": "high",
          "costFactor": 0.12
        }
      ]
    },
    {
      "provider": "Google",
      "name": "Ultra 5x · 演示",
      "overrides": [
        {
          "model": "Gemini 4 Neon",
          "effort": "medium",
          "taskCost": 1.65
        }
      ]
    }
  ],
  "view": {
    "x": "cost",
    "y": "score",
    "log": true,
    "families": [
      "GPT",
      "Claude",
      "Gemini"
    ],
    "efforts": [
      "high",
      "medium"
    ],
    "maxTime": 10,
    "only": false,
    "line": "虚线",
    "opacity": 70
  }
};

export const profileSchema = {
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "BetterAA 个人套餐与视图 v1",
  "type": "object",
  "additionalProperties": false,
  "properties": {
    "version": {
      "const": 1
    },
    "currency": {
      "type": "string",
      "pattern": "^[A-Z]{3}$"
    },
    "usdToCurrency": {
      "type": "number",
      "exclusiveMinimum": 0
    },
    "pricing": {
      "enum": [
        "api",
        "full",
        "personal"
      ]
    },
    "unmatched": {
      "enum": [
        "api",
        "hide"
      ]
    },
    "plans": {
      "type": "array",
      "items": {
        "$ref": "#/$defs/plan"
      },
      "uniqueItems": true,
      "maxItems": 3
    },
    "view": {
      "$ref": "#/$defs/view"
    }
  },
  "required": [
    "version",
    "currency",
    "usdToCurrency",
    "pricing",
    "unmatched",
    "plans"
  ],
  "allOf": [
    {
      "if": {
        "properties": {
          "currency": {
            "const": "USD"
          }
        }
      },
      "then": {
        "properties": {
          "usdToCurrency": {
            "const": 1
          }
        }
      }
    }
  ],
  "$defs": {
    "plan": {
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "provider": {
          "enum": [
            "OpenAI",
            "Anthropic",
            "Google"
          ]
        },
        "name": {
          "type": "string",
          "pattern": "\\S"
        },
        "monthlyPrice": {
          "type": "number",
          "minimum": 0
        },
        "utilization": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1,
          "default": 1
        },
        "coveredModels": {
          "type": "array",
          "items": {
            "type": "string",
            "pattern": "\\S"
          },
          "uniqueItems": true,
          "minItems": 1
        },
        "monthlyApiEquivalent": {
          "type": "number",
          "exclusiveMinimum": 0
        },
        "costFactor": {
          "type": "number",
          "minimum": 0
        },
        "overrides": {
          "type": "array",
          "items": {
            "$ref": "#/$defs/override"
          },
          "uniqueItems": true,
          "minItems": 1
        },
        "source": {
          "type": "string",
          "pattern": "\\S"
        },
        "asOf": {
          "type": "string",
          "format": "date"
        }
      },
      "required": [
        "name",
        "provider"
      ],
      "allOf": [
        {
          "if": {
            "anyOf": [
              {
                "required": [
                  "coveredModels"
                ]
              },
              {
                "required": [
                  "monthlyApiEquivalent"
                ]
              },
              {
                "required": [
                  "costFactor"
                ]
              }
            ]
          },
          "then": {
            "required": [
              "coveredModels"
            ],
            "oneOf": [
              {
                "required": [
                  "monthlyApiEquivalent"
                ]
              },
              {
                "required": [
                  "costFactor"
                ]
              }
            ]
          },
          "else": {
            "required": [
              "overrides"
            ]
          }
        },
        {
          "if": {
            "required": [
              "monthlyApiEquivalent"
            ]
          },
          "then": {
            "required": [
              "monthlyPrice"
            ]
          }
        },
        {
          "if": {
            "required": [
              "overrides"
            ],
            "properties": {
              "overrides": {
                "contains": {
                  "required": [
                    "monthlyApiEquivalent"
                  ]
                }
              }
            }
          },
          "then": {
            "required": [
              "monthlyPrice"
            ]
          }
        }
      ]
    },
    "override": {
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "model": {
          "type": "string",
          "pattern": "\\S"
        },
        "effort": {
          "type": "string",
          "pattern": "\\S"
        },
        "monthlyApiEquivalent": {
          "type": "number",
          "exclusiveMinimum": 0
        },
        "costFactor": {
          "type": "number",
          "minimum": 0
        },
        "taskCost": {
          "type": "number",
          "minimum": 0
        },
        "source": {
          "type": "string",
          "pattern": "\\S"
        },
        "asOf": {
          "type": "string",
          "format": "date"
        }
      },
      "required": [
        "model"
      ],
      "oneOf": [
        {
          "required": [
            "monthlyApiEquivalent"
          ]
        },
        {
          "required": [
            "costFactor"
          ]
        },
        {
          "required": [
            "taskCost"
          ]
        }
      ],
      "allOf": [
        {
          "if": {
            "required": [
              "taskCost"
            ]
          },
          "then": {
            "required": [
              "effort"
            ]
          }
        }
      ]
    },
    "view": {
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "x": {
          "enum": [
            "score",
            "cost",
            "apiCost",
            "time",
            "tokens"
          ]
        },
        "y": {
          "enum": [
            "score",
            "cost",
            "apiCost",
            "time",
            "tokens"
          ]
        },
        "sort": {
          "enum": [
            "score",
            "cost",
            "apiCost",
            "time",
            "tokens"
          ]
        },
        "families": {
          "type": "array",
          "items": {
            "type": "string",
            "pattern": "\\S"
          },
          "uniqueItems": true
        },
        "models": {
          "type": "array",
          "items": {
            "type": "string",
            "pattern": "\\S"
          },
          "uniqueItems": true
        },
        "efforts": {
          "type": "array",
          "items": {
            "type": "string",
            "pattern": "\\S"
          },
          "uniqueItems": true
        },
        "hidden": {
          "type": "array",
          "items": {
            "type": "string",
            "pattern": "\\S"
          },
          "uniqueItems": true
        },
        "pinnedIds": {
          "type": "array",
          "items": {
            "type": "string",
            "pattern": "\\S"
          },
          "uniqueItems": true
        },
        "log": {
          "type": "boolean"
        },
        "connections": {
          "type": "boolean"
        },
        "open": {
          "type": "boolean"
        },
        "only": {
          "type": "boolean"
        },
        "maxCost": {
          "type": "number",
          "minimum": 0
        },
        "maxTime": {
          "type": "number",
          "minimum": 0
        },
        "minScore": {
          "type": "number",
          "minimum": 0
        },
        "query": {
          "type": "string"
        },
        "labels": {
          "enum": [
            "智能",
            "密集",
            "关闭"
          ]
        },
        "opacity": {
          "type": "number",
          "minimum": 0,
          "maximum": 100
        },
        "line": {
          "enum": [
            "实线",
            "虚线",
            "点线",
            "隐藏"
          ]
        },
        "tokenMetric": {
          "enum": [
            "total",
            "input",
            "output",
            "reasoning",
            "answer"
          ]
        }
      },
      "required": []
    }
  }
};
