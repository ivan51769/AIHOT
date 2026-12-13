// 竞品机型参数表（/specs）的数据。source 指向站内文章，另行核对的厂商参数在核验详情单独标明；
// 原文没写的参数留空，页面显示“—”（表示原文未提及，不等于没有），不要凭印象补。新增机型时照同样的规矩加一行。

export interface DeviceSpec {
  brand: string;
  model: string;
  kind: "手机" | "平板";
  /** 已发布、预热、展会展示等，按来源文章当时的说法。 */
  status: string;
  chip?: string;
  display?: string;
  /** 物理内存（RAM）。 */
  ram?: string;
  /** 虚拟内存 / 内存扩展。 */
  virtualRam?: string;
  /** 机身存储，含是否支持存储卡扩展。 */
  storage?: string;
  battery?: string;
  charging?: string;
  camera?: string;
  /** 热成像：模组、分辨率、帧率、测温范围或探测距离。 */
  thermal?: string;
  /** 3.5mm 耳机孔：“有”/“无”，原文没写留空。 */
  headphoneJack?: string;
  protection?: string;
  features?: string;
  body?: string;
  os?: string;
  price?: string;
  source: { articleId: string; title: string; date?: string };
}

export type SpecKey = Exclude<keyof DeviceSpec, "brand" | "model" | "kind" | "status" | "source">;

export const SPEC_COLUMNS: Array<{ key: SpecKey; label: string }> = [
  { key: "chip", label: "处理器" },
  { key: "display", label: "屏幕" },
  { key: "ram", label: "物理内存" },
  { key: "virtualRam", label: "虚拟内存" },
  { key: "storage", label: "存储" },
  { key: "battery", label: "电池" },
  { key: "charging", label: "充电" },
  { key: "camera", label: "影像" },
  { key: "thermal", label: "热成像" },
  { key: "headphoneJack", label: "3.5mm 耳机孔" },
  { key: "protection", label: "防护" },
  { key: "features", label: "其他特色" },
  { key: "body", label: "机身" },
  { key: "os", label: "系统" },
  { key: "price", label: "价格" },
];

export const DEVICE_SPECS: DeviceSpec[] = [
  {
    brand: "Ulefone",
    model: "Armor 35 Pro",
    kind: "手机",
    status: "下月开售",
    battery: "11,000 mAh",
    features: "1.2 km 激光测距仪",
    price: "$430",
    source: { articleId: "vsr0ptuo90088qwmou8b0pkue", title: "Ulefone Armor 35 Pro 搭载 1.2 km 激光测距仪和 11,000 mAh 电池，下月以 $430 开售", date: "2026-11-22" },
  },
  {
    brand: "Ulefone",
    model: "Armor 34 Pro+",
    kind: "手机",
    status: "已发布",
    chip: "MediaTek Dimensity 7400X",
    battery: "25,500 mAh",
    features: "内置投影仪",
    source: { articleId: "ar9wa83bszzqq1clxq956msjd", title: "Ulefone Armor 34 Pro+ 新款户外手机发布，搭载 Dimensity 7400X、内置投影仪和 25,500 mAh 电池", date: "2025-12-16" },
  },
  {
    brand: "AGM",
    model: "H6 Pro",
    kind: "手机",
    status: "已发布",
    chip: "UNISOC T615 八核",
    display: "6.56 英寸 HD+，720 × 1612",
    ram: "6 GB",
    storage: "128 GB，支持 microSD",
    battery: "5,000 mAh",
    camera: "50 MP 主摄 + 2 MP 微距，8 MP 前置",
    headphoneJack: "有",
    protection: "IP68 / IP69K",
    features: "双 Nano-SIM + microSD 三卡槽",
    body: "11.65 mm（最厚 12.73 mm），248 g",
    os: "Android 16",
    source: { articleId: "n9emng2y47k4szfz3xz31h4xu", title: "AGM H6 Pro 发布：纤薄三防手机配 5000mAh 电池和 Android 16", date: "2026-11-02" },
  },
  {
    brand: "AGM",
    model: "G3 Pro",
    kind: "手机",
    status: "在售",
    chip: "MediaTek Dimensity 7300，5G",
    display: "6.72 英寸 120 Hz",
    ram: "12 GB",
    storage: "512 GB，可扩展",
    battery: "10,000 mAh",
    charging: "33 W 有线，18 W 无线",
    camera: "64 MP 主摄",
    thermal: "512 × 384，25 FPS；测温 -20~150 °C / 100~550 °C",
    protection: "IP68 / IP69K，MIL-STD-810H",
    features: "116 dB 扬声器，露营灯",
    source: { articleId: "ojvu7i97u29alhluusbebi2se", title: "AGM G3 Pro 获主流科技媒体评为最佳热成像三防手机", date: "2026-04-10" },
  },
  {
    brand: "AGM",
    model: "G2 Guardian",
    kind: "手机",
    status: "在售",
    chip: "Qualcomm QCM6490",
    display: "6.58 英寸 FHD+ 120 Hz",
    battery: "7,000 mAh",
    camera: "108 MP 后置",
    thermal: "远距热成像单筒，最远约 500 m 探测",
    protection: "IP68 / IP69K，MIL-STD-810H",
    features: "109 dB 扬声器",
    source: { articleId: "lgx4r7tvmpgfk52pyy89b28sq", title: "AGM Mobile 2026 年最佳三防手机：AGM G3 Pro、AGM G2 Guardian 与 AGM H Max 三款精选", date: "2026-01-27" },
  },
  {
    brand: "AGM",
    model: "H Max",
    kind: "手机",
    status: "在售",
    display: "6.56 英寸 90 Hz",
    ram: "8 GB",
    storage: "256 GB",
    battery: "10,000 mAh",
    protection: "IP68 / IP69K，MIL-STD-810H",
    features: "双卡，NFC",
    source: { articleId: "lgx4r7tvmpgfk52pyy89b28sq", title: "AGM Mobile 2026 年最佳三防手机：AGM G3 Pro、AGM G2 Guardian 与 AGM H Max 三款精选", date: "2026-01-27" },
  },
  {
    brand: "AGM",
    model: "PAD P3 Compact",
    kind: "平板",
    status: "已上市",
    chip: "MediaTek Helio G99",
    display: "8.68 英寸 HD 120 Hz",
    ram: "6 GB",
    storage: "128 GB",
    battery: "7,200 mAh",
    camera: "50 MP 后置",
    protection: "IP68 / IP69K，MIL-STD-810H",
    features: "露营灯，NFC，双卡 + eSIM（全球版 4G，美版仅 WiFi）",
    body: "14.5 mm",
    source: { articleId: "czwuf2tmiv49zcqpxkr4mdqx6", title: "AGM Mobile 正式发布 AGM PAD P3 Compact 8 英寸三防平板，现已上市", date: "2026-08-19" },
  },
  {
    brand: "FOSSiBOT",
    model: "F115 Ultra",
    kind: "手机",
    status: "在售",
    chip: "MediaTek Dimensity 7100，5G",
    display: "6.78 英寸 FHD+，120 Hz",
    ram: "12 GB",
    virtualRam: "最高扩展 24 GB",
    storage: "256 GB",
    charging: "33 W 快充",
    os: "Android 16",
    battery: "20,000 mAh",
    camera: "64 MP 夜视 + 50 MP 主摄，32 MP 前置",
    features: "1200 m 激光测距，AI 助手",
    source: { articleId: "f3qgjjdpop3ze5asa9ds3btwy", title: "FOSSiBOT F115 Ultra 评测：配 64MP 夜视摄像头、1200m 激光测距和 20000mAh 电池的 5G AI 三防手机", date: "2026-08-12" },
  },
  {
    brand: "Unihertz",
    model: "Tank 5 Pro",
    kind: "手机",
    status: "MWC 2026 展示",
    camera: "50 MP",
    thermal: "FLIR Lepton 3.1R 长波红外模组",
    protection: "IP68",
    features: "内置 DLP 投影仪",
    source: { articleId: "jbjk7qiwu6suxfjj3btueb5xy", title: "Unihertz 将在 MWC 2026 展示 Titan 2 Elite 与 Tank 5 Pro", date: "2026-02-04" },
  },
  {
    brand: "Unihertz",
    model: "Titan 2",
    kind: "手机",
    status: "在售",
    os: "计划支持至 Android 19，软件更新至 2030 年",
    price: "USD 489.99（2026-03-23 起）",
    source: { articleId: "kl32hh1cch6b63rtrnpopwye8", title: "Unihertz Titan 2 更新：自 23 March 2026 起零售价调整为 USD 489.99，软件支持延长", date: "2026-03-18" },
  },
  {
    brand: "DOOGEE",
    model: "Note80 Max",
    kind: "手机",
    status: "展会展示",
    display: "7.14 英寸 120 Hz，带后置副屏",
    battery: "8,000 mAh",
    source: { articleId: "qp0uz5ww4p59fytie2aisf05g", title: "DOOGEE 在 Thailand Mobile Expo 2026 的首次参展收官，重点展示 Note60 W 与创新智能体验", date: "2026-11-11" },
  },
  {
    brand: "DOOGEE",
    model: "Note60 W",
    kind: "手机",
    status: "展会首发，即将上市",
    display: "6.38 英寸 16:10 宽屏直屏",
    os: "Android 17",
    source: { articleId: "qp0uz5ww4p59fytie2aisf05g", title: "DOOGEE 在 Thailand Mobile Expo 2026 的首次参展收官，重点展示 Note60 W 与创新智能体验", date: "2026-11-11" },
  },
  {
    brand: "DOOGEE",
    model: "M30 Pro",
    kind: "手机",
    status: "展会展示",
    display: "1.3 英寸可自定义背屏",
    battery: "8,000 mAh",
    price: "$200 价位",
    source: { articleId: "rp417csynu07wt91mq271vi75", title: "DOOGEE 首次亮相 Global Sources Indonesia 2026，展示三大 AI 生态", date: "2026-09-18" },
  },
  {
    brand: "DOOGEE",
    model: "Tab E3 Max",
    kind: "平板",
    status: "展会展示",
    display: "14 英寸 2.1K",
    source: { articleId: "rp417csynu07wt91mq271vi75", title: "DOOGEE 首次亮相 Global Sources Indonesia 2026，展示三大 AI 生态", date: "2026-09-18" },
  },
  {
    brand: "DOOGEE",
    model: "Wide Core",
    kind: "手机",
    status: "曝光",
    display: "宽屏",
    battery: "6,500 mAh",
    source: { articleId: "vut4kvn36kkat6qie8wer4j60", title: "Doogee 揭晓 Wide Core 手机，配 6,500mAh 电池", date: "2026-11-23" },
  },
  {
    brand: "CUBOT",
    model: "KINGKONG ES 5",
    kind: "手机",
    status: "预热",
    battery: "7,000 mAh",
    protection: "三防设计（未写明等级）",
    source: { articleId: "xl86c9bp4p8hefsczmp1chw22", title: "CUBOT KINGKONG ES 5 预热：配备 7,000mAh 电池与三防设计", date: "2026-06-12" },
  },
];

/** 电池容量的 mAh 数，用来排序；没写的排在最后。 */
export function batteryMah(d: Pick<DeviceSpec, "battery">): number {
  const m = /([\d,]+)\s*mAh/.exec(d.battery ?? "");
  return m ? Number(m[1]!.replace(/,/g, "")) : -1;
}
