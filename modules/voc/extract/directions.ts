import type { VocBrand } from "../catalog.ts";

export interface ModelBreakdownChip {
  /** null 表示品牌泛指（brand_only，无具体型号） */
  modelId: string | null;
  brand: VocBrand;
  brandLabel: string;
  /** 展示名：如 "Armor 24" 或 "品牌泛指 (Ulefone)" */
  label: string;
  isBrandOnly: boolean;
  count: number;
}

export type DirectionArrow = "↑" | "↓" | "⚡" | "•";

export interface ActionDirectionItem {
  key: string;
  arrow: DirectionArrow;
  labelZh: string;
  count: number;
  sampleInsightZh: string | null;
}

export interface DirectionEvidenceInput {
  topicKey: string;
  polarity?: "positive" | "negative" | "neutral" | null;
  action?: "add" | "remove" | "improve" | "gap" | null;
  quote?: string | null;
  summaryZh?: string | null;
  explicitDirection?: string | null;
}

interface DirectionRule {
  key: string;
  arrow: DirectionArrow;
  labelZh: string;
  match: (text: string, input: DirectionEvidenceInput) => boolean;
}

const DIRECTION_RULES_BY_TOPIC: Readonly<Record<string, readonly DirectionRule[]>> = {
  weight_bulk: [
    {
      key: "weight_accept_heavy",
      arrow: "↑",
      labelZh: "接受厚重换大电池/防护",
      match: (t, i) =>
        /worth\s+the\s+weight|don'?t\s+mind.*(?:heavy|weight|bulk)|like.*(?:heavy|chunky|solid)|solid\s+feel|trade.?off|接受.*(?:厚重|重量)|不介意.*重|手感扎实/i.test(t) ||
        (i.polarity === "positive" && /heavy|weight|solid|厚重|扎实/i.test(t)),
    },
    {
      key: "weight_lighter",
      arrow: "↓",
      labelZh: "减轻机身重量/做薄",
      match: (t) =>
        /heavy|heavier|bulk|bulky|thick|brick|pita\s+to\s+carry|carry.*pain|carrying.*(?:pain|not\s+very\s+practical|hard|difficult)|too\s+big|pocket|lighter|slim|thin|weight|schwer|lourd|pesado|太重|偏重|过重|笨重|厚重|体积大|携带.*不便|携带困难|携带负担|减轻|变轻|做薄|轻薄/i.test(t),
    },
  ],
  battery_life: [
    {
      key: "battery_drain_fix",
      arrow: "⚡",
      labelZh: "修复异常掉电与耗电快",
      match: (t) => /drain|dies?\s+fast|bad\s+battery|poor\s+battery|耗电快|掉电|续航差|续航缩水/i.test(t),
    },
    {
      key: "battery_fast_charge",
      arrow: "↑",
      labelZh: "提升快充功率/缩短充电耗时",
      match: (t) => /slow\s+charg|fast\s+charg|charging\s+speed|wireless\s+charg|usb.?c|watt|\b\d+w\b|快充|充电慢|充电速度|无线充/i.test(t),
    },
    {
      key: "battery_swappable",
      arrow: "↑",
      labelZh: "支持可拆卸/便捷换电",
      match: (t) => /swappable|removable\s+battery|replace.*battery|可拆卸|换电|热插拔/i.test(t),
    },
    {
      key: "battery_keep_endurance",
      arrow: "↑",
      labelZh: "保持超长续航/大电池优势",
      match: (t, i) =>
        i.polarity === "positive" &&
        /battery|mah|endurance|days?|lasts|big\s+battery|large\s+battery|电池|续航|大电池|耐用/i.test(t),
    },
    {
      key: "battery_improve_endurance",
      arrow: "↑",
      labelZh: "改善实际续航表现",
      match: (t) => /battery|mah|endurance|autonomy|power|电池|续航|电量/i.test(t),
    },
  ],
  battery_safety: [
    {
      key: "battery_safety_fix",
      arrow: "⚡",
      labelZh: "杜绝电池鼓包与异常发热",
      match: (t) => /swell|pillow|bulg|overheat|hot|fire|explode|safety|鼓包|膨胀|发热|发烫|过热|安全/i.test(t),
    },
  ],
  os_update_stability: [
    {
      key: "os_faster_updates",
      arrow: "↑",
      labelZh: "加快系统与安全补丁更新",
      match: (t) =>
        /update|patch|android\s*\d+|never\s+update|no\s+update|not\s+get\s+update|security|long.?term|support|更新|补丁|升级|系统维护|长期支持/i.test(t),
    },
    {
      key: "os_fix_bugs_lag",
      arrow: "⚡",
      labelZh: "修复系统 Bug 与卡顿",
      match: (t) => /bug|lag|freeze|crash|bootloop|glitch|slow|卡顿|闪退|死机|重启|故障|问题/i.test(t),
    },
    {
      key: "os_keep_stable",
      arrow: "↑",
      labelZh: "保持系统流畅与稳定性",
      match: (t, i) => i.polarity === "positive" && /smooth|stable|clean|fast|work.*fine|稳定|流畅|干净/i.test(t),
    },
  ],
  bloatware_apps: [
    {
      key: "bloatware_remove",
      arrow: "↓",
      labelZh: "精简预装应用/移除广告与隐患",
      match: (t) => /bloat|preinstall|malware|adware|ads|spam|supply\s+chain|proxy|trojan|预装|广告|恶意软件|冗余/i.test(t),
    },
  ],
  open_os_flashing: [
    {
      key: "open_os_bootloader",
      arrow: "↑",
      labelZh: "开放 Bootloader 与第三方 ROM 支持",
      match: (t) => /bootloader|lineage|graphene|custom\s+rom|root|kernel|linux|open.?source|flash|unlock|刷机|开源|第三方系统/i.test(t),
    },
  ],
  privacy_carrier_lock: [
    {
      key: "privacy_fix",
      arrow: "⚡",
      labelZh: "强化隐私合规与解除运营商限制",
      match: (t) => /privacy|track|telemetry|spy|carrier|lock|imei|permission|surveillance|隐私|追踪|运营商|权限|限制/i.test(t),
    },
  ],
  camera_photo: [
    {
      key: "camera_keep_quality",
      arrow: "↑",
      labelZh: "保持拍照与影像优势",
      match: (t, i) => i.polarity === "positive" && /camera|photo|sharp|good|great|拍照|相机|清晰|画质/i.test(t),
    },
    {
      key: "camera_improve_quality",
      arrow: "↑",
      labelZh: "提升拍照清晰度/夜拍与对焦",
      match: (t) => /camera|photo|night|blur|focus|low.?light|lens|video|zoom|shutter|拍照|相机|画质|夜拍|对焦|噪点/i.test(t),
    },
  ],
  thermal_night_vision: [
    {
      key: "thermal_upgrade",
      arrow: "↑",
      labelZh: "升级热成像/夜视清晰度与实用性",
      match: (t) => /thermal|flir|night\s*vision|infrared|ir\b|热成像|夜视|红外/i.test(t),
    },
  ],
  durability_rugged: [
    {
      key: "durability_reinforce",
      arrow: "↑",
      labelZh: "强化抗摔结构与防水密封",
      match: (t, i) =>
        (i.polarity === "negative" || i.action === "improve" || i.action === "gap") &&
        /rugged|drop|water|crack|break|broke|seal|ip6[89]|durab|抗摔|防水|碎屏|进水|损坏|耐用/i.test(t),
    },
    {
      key: "durability_keep",
      arrow: "↑",
      labelZh: "保持军工级抗摔防水优势",
      match: (t) => /rugged|drop|stair|concrete|water|wash|mud|tough|durab|fine|beat|tank|抗摔|耐用|防水|耐造|坚固|结实/i.test(t),
    },
  ],
  display_screen: [
    {
      key: "display_upgrade",
      arrow: "↑",
      labelZh: "提升屏幕亮度/刷新率与触控",
      match: (t) => /screen|display|bright|amoled|lcd|hz|refresh|touch|glove|secondary|rear|屏幕|亮度|刷新率|触控|副屏|背屏/i.test(t),
    },
  ],
  flashlight_speaker: [
    {
      key: "flashlight_speaker_keep",
      arrow: "↑",
      labelZh: "保留高亮露营灯与大音量外放",
      match: (t, i) =>
        (i.polarity === "positive" || i.action === "add") &&
        /flashlight|led|torch|camping|speaker|loud|volume|手电|露营灯|照明|扬声器|外放|音量/i.test(t),
    },
    {
      key: "flashlight_speaker_improve",
      arrow: "↑",
      labelZh: "优化户外照明或扬声器音质",
      match: (t) => /flashlight|led|torch|camping|speaker|audio|sound|volume|手电|露营灯|扬声器|音质|音量/i.test(t),
    },
  ],
  ports_hardware_io: [
    {
      key: "ports_keep_expand",
      arrow: "↑",
      labelZh: "保留 3.5mm/SD 卡槽并优化防水塞",
      match: (t) => /jack|headphone|microsd|sd\s*card|sim|button|switch|usb|port|flap|dock|accessory|耳机孔|卡槽|按键|接口|防水塞|配件/i.test(t),
    },
  ],
  performance_hardware: [
    {
      key: "perf_upgrade",
      arrow: "↑",
      labelZh: "升级处理器性能与真实内存配置",
      match: (t) => /ram|swap|cpu|soc|chip|processor|storage|performance|flagship|spec|dimensity|snapdragon|helio|内存|处理器|芯片|性能|配置/i.test(t),
    },
  ],
  network_compatibility: [
    {
      key: "network_compat_improve",
      arrow: "↑",
      labelZh: "优化海外运营商频段与网络兼容",
      match: (t) => /5g|4g|lte|verizon|t-mobile|at&t|carrier|activate|signal|wifi|nic|network|gps|nfc|esim|band|compat|网络|信号|运营商|激活|网卡|兼容|频段/i.test(t),
    },
  ],
  price_value: [
    {
      key: "price_keep_value",
      arrow: "↑",
      labelZh: "保持高性价比定价优势",
      match: (t, i) =>
        i.polarity === "positive" &&
        /under\s*\$?\d+|cheap|affordable|budget|worth|value|price|性价比|便宜|划算|低价/i.test(t),
    },
    {
      key: "price_lower",
      arrow: "↓",
      labelZh: "降低售价/增强同价位性价比",
      match: (t) => /expensive|atrocious|overpriced|cost|price|tax|duty|tariff|贵|价格|溢价|性价比|税费/i.test(t),
    },
  ],
  after_sales_warranty: [
    {
      key: "after_sales_improve",
      arrow: "↑",
      labelZh: "完善海外售后维修与备件供应",
      match: (t) => /warranty|repair|support|rma|spare|part|return|refund|service|ecodesign|售后|维修|质保|客服|备件|退换/i.test(t),
    },
  ],
  channel_availability: [
    {
      key: "channel_expand",
      arrow: "↑",
      labelZh: "拓宽海外购买渠道与现货供应",
      match: (t) => /sold\s+out|stock|availab|deliver|ship|channel|buy|store|region|缺货|售罄|渠道|购买|发货|供货/i.test(t),
    },
  ],
  brand_recognition: [
    {
      key: "brand_trust_build",
      arrow: "↑",
      labelZh: "强化海外品牌信任与口碑透明",
      match: (t) => /brand|trust|reputation|unknown|reliable|scam|品牌|信任|口碑|可靠/i.test(t),
    },
  ],
};

function inferArrowFromExplicit(explicit: string, action?: DirectionEvidenceInput["action"]): DirectionArrow {
  if (/^(减少|减轻|降低|移除|删除|精简|去掉|去除|做薄|缩减)/.test(explicit) || action === "remove") return "↓";
  if (/^(修复|解决|杜绝|消除|解除|避免)/.test(explicit)) return "⚡";
  return "↑";
}

/**
 * 严格基于真实原文引文与摘要判定明确调整方向：
 * 1) 若抽取记录已显式提供 action_direction，优先采用；
 * 2) 否则按受控主题 + 真实双语证据文本精确匹配方向；
 * 3) 若原文未指明具体方向，如实归入 `unspecified`（「未指明具体方向」），绝不编造。
 */
export function inferActionDirection(input: DirectionEvidenceInput): {
  key: string;
  arrow: DirectionArrow;
  labelZh: string;
} {
  const explicit = (input.explicitDirection ?? "").trim();
  if (explicit.length >= 2) {
    return {
      key: `explicit:${explicit}`,
      arrow: inferArrowFromExplicit(explicit, input.action),
      labelZh: explicit,
    };
  }

  const combined = `${input.quote ?? ""} ${input.summaryZh ?? ""}`.trim();
  if (!combined) {
    return { key: "unspecified", arrow: "•", labelZh: "未指明具体方向" };
  }

  const rules = DIRECTION_RULES_BY_TOPIC[input.topicKey];
  if (rules) {
    for (const rule of rules) {
      if (rule.match(combined, input)) {
        return { key: rule.key, arrow: rule.arrow, labelZh: rule.labelZh };
      }
    }
  }

  return { key: "unspecified", arrow: "•", labelZh: "未指明具体方向" };
}

/**
 * 将同一主题下的多条真实证据聚合成「明确调整方向」列表（按条数降序，「未指明具体方向」沉底）。
 */
export function aggregateActionDirections(
  evidences: readonly DirectionEvidenceInput[],
): ActionDirectionItem[] {
  const map = new Map<string, ActionDirectionItem>();
  for (const ev of evidences) {
    const dir = inferActionDirection(ev);
    const existing = map.get(dir.key);
    const cleanSummary = (ev.summaryZh ?? "").replace(/\s+/g, " ").trim() || null;
    if (existing) {
      existing.count += 1;
      if (!existing.sampleInsightZh && cleanSummary) {
        existing.sampleInsightZh = cleanSummary;
      }
    } else {
      map.set(dir.key, {
        key: dir.key,
        arrow: dir.arrow,
        labelZh: dir.labelZh,
        count: 1,
        sampleInsightZh: cleanSummary,
      });
    }
  }

  return [...map.values()].sort((a, b) => {
    const aUnspec = a.key === "unspecified" ? 1 : 0;
    const bUnspec = b.key === "unspecified" ? 1 : 0;
    if (aUnspec !== bUnspec) return aUnspec - bUnspec;
    if (b.count !== a.count) return b.count - a.count;
    return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
  });
}

export interface ModelEvidenceRow {
  feedbackId: string;
  brand: VocBrand;
  brandLabel: string;
  modelId: string | null;
  modelName: string | null;
}

/**
 * 将同一主题下的真实归属记录聚合成具体机型胶囊列表：
 * - 有具体型号（model_exact）的记录按 modelId 去重计数并展示真实型号名（如 "Armor 24"）；
 * - 仅品牌归属（brand_only，modelId 为空）的记录按品牌如实汇总为「品牌泛指 (Ulefone)」，绝不编造型号！
 */
export function aggregateModelBreakdown(rows: readonly ModelEvidenceRow[]): ModelBreakdownChip[] {
  const seenFeedback = new Map<string, Set<string>>();
  const metaMap = new Map<string, Omit<ModelBreakdownChip, "count">>();

  for (const r of rows) {
    const isBrandOnly = !r.modelId || !r.modelName;
    const slotKey = isBrandOnly ? `brand_only:${r.brand}` : `model:${r.modelId}`;
    let fbSet = seenFeedback.get(slotKey);
    if (!fbSet) {
      fbSet = new Set<string>();
      seenFeedback.set(slotKey, fbSet);
      metaMap.set(slotKey, {
        modelId: isBrandOnly ? null : r.modelId,
        brand: r.brand,
        brandLabel: r.brandLabel,
        label: isBrandOnly ? `品牌泛指 (${r.brandLabel})` : r.modelName!,
        isBrandOnly,
      });
    }
    fbSet.add(r.feedbackId);
  }

  const chips: ModelBreakdownChip[] = [];
  for (const [slotKey, fbSet] of seenFeedback.entries()) {
    const meta = metaMap.get(slotKey)!;
    chips.push({ ...meta, count: fbSet.size });
  }

  return chips.sort((a, b) => {
    if (a.isBrandOnly !== b.isBrandOnly) return a.isBrandOnly ? 1 : -1;
    if (b.count !== a.count) return b.count - a.count;
    return a.label < b.label ? -1 : a.label > b.label ? 1 : 0;
  });
}
