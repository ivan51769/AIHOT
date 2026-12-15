/**
 * 受控主题词典（Canonical Topic Taxonomy）与中英文同义词归并引擎。
 * 解决自由抽取导致「坚固耐用 / 抗摔耐用 / 跌落水泥地无碍」各占 1 条、无法聚合统计的问题。
 */
export interface CanonicalTopic {
  readonly key: string;
  readonly labelZh: string;
  readonly dimension: string;
  readonly patterns: readonly RegExp[];
}

export const CANONICAL_TOPICS: readonly CanonicalTopic[] = [
  {
    key: "durability_rugged",
    labelZh: "耐用与抗摔防水",
    dimension: "ruggedness_drop_water",
    patterns: [
      /durab|rugged|drop|bombproof|waterproof|ip6[89]|dust|shock|impact|indestructible|tough|scratch|back_material/i,
      /耐用|抗摔|耐摔|抗跌|跌落|防水|防尘|三防|坚固|结实|耐造|抗冲击|水泥地|背板耐用/,
    ],
  },
  {
    key: "battery_safety",
    labelZh: "电池安全与鼓包",
    dimension: "battery_charging",
    patterns: [
      /battery_swell|pillow|bulg|explode|overheat.*battery|battery_safety|fire_hazard/i,
      /鼓包|电池安全|发烫|过热|起火|膨胀/,
    ],
  },
  {
    key: "battery_life",
    labelZh: "电池续航与充电",
    dimension: "battery_charging",
    patterns: [
      /battery|charge|charging|mah|power_bank|swappable|usb.?c|wireless_charg|endurance|autonomy|akku|bater[ií]a/i,
      /续航|电池|充电|快充|换电|热插拔|电量|耗电/,
    ],
  },
  {
    key: "weight_bulk",
    labelZh: "体积与机身重量",
    dimension: "weight_ergonomics",
    patterns: [
      /weight|heavy|bulk|thick|slim|thin|pocket|ergonom|brick|size|one.?hand|schwer|lourd|pesant|pesado/i,
      /重量|偏重|过重|笨重|太重|厚重|体积|纤薄|轻薄|手感|单手|口袋/,
    ],
  },
  {
    key: "open_os_flashing",
    labelZh: "开放系统与刷机支持",
    dimension: "os_software_update",
    patterns: [
      /graphene|lineage|custom_rom|bootloader|root|linux|open_source|bsp|kernel|flashing|unlock/i,
      /刷机|开放系统|自定义系统|开源系统|内核源码|GrapheneOS|Lineage/i,
    ],
  },
  {
    key: "os_update_stability",
    labelZh: "系统更新与软件流畅度",
    dimension: "os_software_update",
    patterns: [
      /os_update|android_update|security_patch|firmware|android_port|smoothness|lag|freeze|bug|crash|software_update|long_term_update|update_cycle/i,
      /系统更新|安全补丁|安卓.*更新|系统移植|系统适配|流畅度|卡顿|闪退|软件支持|系统支持|更新周期/,
    ],
  },
  {
    key: "privacy_carrier_lock",
    labelZh: "隐私与运营商限制",
    dimension: "os_software_update",
    patterns: [
      /privacy|imei|carrier|tracking|telemetry|spyware|camera_stream|lock|surveillance/i,
      /隐私|运营商|IMEI|追踪|监控|摄像头流|权限|默认共享|默认公开/,
    ],
  },
  {
    key: "bloatware_apps",
    labelZh: "预装应用与广告",
    dimension: "os_software_update",
    patterns: [/bloatware|preinstall|adware|spam_app/i, /预装|冗余应用|广告/],
  },
  {
    key: "thermal_night_vision",
    labelZh: "热成像与夜视功能",
    dimension: "thermal_night_vision",
    patterns: [/thermal|flir|night_vision|infrared|ir_cam/i, /热成像|夜视|红外/],
  },
  {
    key: "camera_photo",
    labelZh: "常规影像与拍照",
    dimension: "camera_photo",
    patterns: [/camera|photo|video_record|lens|low_light|shutter|selfie|zoom/i, /拍照|相机|影像|镜头|画质|噪点|暗光/],
  },
  {
    key: "display_screen",
    labelZh: "屏幕显示与副屏",
    dimension: "display_screen",
    patterns: [/display|screen|brightness|amoled|lcd|refresh_rate|touch|glove|rear_secondary|sub_screen/i, /屏幕|副屏|背屏|亮度|触控|手套|刷新率/],
  },
  {
    key: "flashlight_speaker",
    labelZh: "露营灯与户外扬声器",
    dimension: "audio_speaker",
    patterns: [/flashlight|camping_light|torch|led_light|speaker|loud|volume|walkie|intercom|audio_out/i, /手电|露营灯|照明|扬声器|外放|音量|对讲/],
  },
  {
    key: "ports_hardware_io",
    labelZh: "接口与硬件扩展",
    dimension: "accessories_ecosystem",
    patterns: [/audio_jack|headphone|microsd|sd_card|sim_slot|custom_button|physical_switch|rangefinder|laser|accessory|endoscope|dock/i, /耳机孔|SD卡|卡槽|按键映射|物理开关|测距|配件|扩展接口|防水塞/],
  },
  {
    key: "performance_hardware",
    labelZh: "性能与硬件配置",
    dimension: "performance_soc",
    patterns: [/performance|soc|cpu|ram|dimensity|snapdragon|helio|memory|storage|flagship_spec|hardware_spec/i, /性能|处理器|内存|旗舰配置|硬件配置|硬件潜力|芯片/],
  },
  {
    key: "network_compatibility",
    labelZh: "信号网络与应用兼容",
    dimension: "network_5g_gps",
    patterns: [/5g|4g|lte|signal|gps|nfc|esim|rcs|banking_app|compatib|band|wifi|bluetooth|sport_track|voip/i, /信号|网络|兼容性|银行应用|运动追踪|eSIM|RCS|GPS|NFC/],
  },
  {
    key: "price_value",
    labelZh: "价格与性价比",
    dimension: "price_value",
    patterns: [/price|cheap|budget|value|cost|expensive|import_duty|tax|tariff|affordable/i, /价格|性价比|便宜|高配|贵|税费|关税|成本/],
  },
  {
    key: "after_sales_warranty",
    labelZh: "售后维修与合规保障",
    dimension: "after_sales_warranty",
    patterns: [/warranty|after_sales|repair|support|customer_service|rma|ecodesign|spare_part|return|refund/i, /售后|维修|质保|客服|退换|合规|备件|支持链接/],
  },
  {
    key: "channel_availability",
    labelZh: "购买渠道与供货交付",
    dimension: "delivery_packaging",
    patterns: [/channel|availab|delivery|shipping|import|region|buy_link|anti_competition|store|stock/i, /渠道|购买|购机|交付|物流|缺席|发货|供货|跨区/],
  },
  {
    key: "brand_recognition",
    labelZh: "品牌认知与信任",
    dimension: "brand_trust",
    patterns: [/brand_trust|brand_longevity|brand_recognition|reputation|trust|unknown_brand/i, /品牌认知|品牌知名度|品牌认可|品牌存续|口碑|信任/],
  },
];

export const CANONICAL_TOPIC_MAP = new Map<string, CanonicalTopic>(
  CANONICAL_TOPICS.map((t) => [t.key, t]),
);

const DIMENSION_FALLBACK_TOPIC: Record<string, { key: string; labelZh: string }> = {
  battery_charging: { key: "battery_life", labelZh: "电池续航与充电" },
  ruggedness_drop_water: { key: "durability_rugged", labelZh: "耐用与抗摔防水" },
  thermal_night_vision: { key: "thermal_night_vision", labelZh: "热成像与夜视功能" },
  camera_photo: { key: "camera_photo", labelZh: "常规影像与拍照" },
  display_screen: { key: "display_screen", labelZh: "屏幕显示与副屏" },
  weight_ergonomics: { key: "weight_bulk", labelZh: "体积与机身重量" },
  performance_soc: { key: "performance_hardware", labelZh: "性能与硬件配置" },
  network_5g_gps: { key: "network_compatibility", labelZh: "信号网络与应用兼容" },
  audio_speaker: { key: "flashlight_speaker", labelZh: "露营灯与户外扬声器" },
  os_software_update: { key: "os_update_stability", labelZh: "系统更新与软件流畅度" },
  after_sales_warranty: { key: "after_sales_warranty", labelZh: "售后维修与合规保障" },
  price_value: { key: "price_value", labelZh: "价格与性价比" },
  accessories_ecosystem: { key: "ports_hardware_io", labelZh: "接口与硬件扩展" },
  delivery_packaging: { key: "channel_availability", labelZh: "购买渠道与供货交付" },
  brand_trust: { key: "brand_recognition", labelZh: "品牌认知与信任" },
};

/**
 * 将自由抽取或同义表述（key + labelZh + dimension）确定性归并到受控主题键与标准中文主题名。
 */
export function canonicalizeTopic(
  rawKey: string | null | undefined,
  rawLabelZh: string | null | undefined,
  dimension?: string | null,
): { topicKey: string; topicLabelZh: string } {
  const keyClean = (rawKey ?? "").trim().toLowerCase();
  const exact = CANONICAL_TOPIC_MAP.get(keyClean);
  if (exact) return { topicKey: exact.key, topicLabelZh: exact.labelZh };

  const haystack = `${keyClean} ${rawLabelZh ?? ""}`.trim();
  for (const topic of CANONICAL_TOPICS) {
    if (topic.patterns.some((re) => re.test(haystack))) {
      return { topicKey: topic.key, topicLabelZh: topic.labelZh };
    }
  }

  if (dimension && DIMENSION_FALLBACK_TOPIC[dimension]) {
    const fb = DIMENSION_FALLBACK_TOPIC[dimension]!;
    return { topicKey: fb.key, topicLabelZh: fb.labelZh };
  }

  return { topicKey: "other_general", topicLabelZh: "其他综合反馈" };
}

export const CANONICAL_TOPIC_KEYS_PROMPT_LIST = CANONICAL_TOPICS.map(
  (t) => `${t.key} (${t.labelZh})`,
).join(", ");
