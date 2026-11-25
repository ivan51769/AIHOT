// 三防手机竞品情报的分类、标签与品牌名录。我方品牌 Ulefone、RugOne，其余为同梯队竞品。
// 分类 key 会出现在网址和接口里（/all?category=…），上线后保持稳定；标签和名录可以随时增减。

/**
 * 网页上的类别（筛选栏、卡片角标、RSS 分类订阅）。key 是网址和接口里的身份，上线后不要改。
 * section 是日报分节；guide 告诉结构抽取模型这一类收什么、和相邻类别的边界在哪。
 */
export const CATEGORIES = [
  { key: "new-devices", tagColor: "indigo", label: "新机", feedLabel: "新机发布", section: "新机发布", guide: "品牌正式发布、预热、开售或曝光的新机型（三防手机、三防平板、对讲/夜视/投影等特种机型及其新版本）。重点是“出了哪款新机”；只谈已上市机型的功能或固件归功能参数。" },
  { key: "features", tagColor: "turquoise", label: "功能参数", feedLabel: "新功能与参数", section: "新功能与参数", guide: "机型的特殊新功能和具体参数：电池容量、快充、防护等级（IP68/IP69K/MIL-STD-810H）、摄像头（夜视/热成像/微距）、芯片、屏幕、扬声器、对讲、投影、露营灯、卫星通信，以及系统和固件更新。" },
  { key: "market", tagColor: "orange", label: "渠道营销", feedLabel: "渠道与营销", section: "渠道与营销", guide: "众筹、首发价与促销、电商平台上架、区域市场进入、代言与联名、渠道合作。重点是价格、时间和渠道；单纯介绍产品本身归新机或功能参数。" },
  { key: "reviews", tagColor: "green", label: "评测口碑", feedLabel: "评测与口碑", section: "评测与口碑", guide: "媒体评测、上手、拆解、对比测试，以及用户反馈与投诉。重点是第三方对机器表现的判断。", commentary: true },
  { key: "industry", tagColor: "purple", label: "行业", feedLabel: "行业动态", section: "行业动态", guide: "三防/户外手机市场整体变化、公司经营、认证与政策、供应链和芯片平台变化、行业展会。" },
] as const satisfies ReadonlyArray<{ key: string; tagColor: string; label: string; feedLabel?: string; section: string; guide: string; commentary?: true }>;

/** 最受关注的一类发布：新机。日报报头显示“N 款新机”。 */
export const RELEASE: { category: string; tag: string; unit: string } | null = { category: "new-devices", tag: "新机发布", unit: "款新机" };

/** 周报月报总述里可以直接写的行业通用词（小写）。 */
export const PLAIN_TERMS: readonly string[] = ["ip68", "ip69k", "mil-std-810h", "nfc", "5g", "4g", "android", "mah", "soc"];

/**
 * 内容类型 key 保持框架原名（代码与评测依赖这些 key），含义按本行业解释，写在 prompts/content-understanding.md 与 selection-score.md：
 *   model_release=新机型发布  product_launch=新功能/配件/固件  tool_or_prompt=使用技巧  research_paper=技术或认证报告
 *   industry_event=渠道、众筹、经营与市场  opinion_analysis=观点与行业分析  tutorial_explainer=评测、上手与对比
 */
export const ITEM_TYPES = ["model_release", "product_launch", "tool_or_prompt", "research_paper", "industry_event", "opinion_analysis", "tutorial_explainer"] as const;

// ── 标签词表 ────────────────────────────────────────────────────────────────────────────

/** 每篇资料的第一个标签必须是这些“分类标签”之一。 */
export const CATEGORY_TAGS = [
  "新机发布", "功能参数", "系统固件", "众筹促销", "渠道市场", "评测/上手", "用户口碑", "行业动态", "认证/政策", "其他",
] as const;

/** 可选的主题标签。 */
export const TOPIC_TAGS = [
  "三防手机", "三防平板", "大电池", "快充", "夜视", "热成像", "对讲机", "投影", "露营灯", "卫星通信", "5G", "防护等级", "影像", "芯片平台", "Android 系统", "众筹", "Amazon", "AliExpress",
] as const;

/** 可选的实体标签（品牌）。 */
export const ENTITY_TAGS = ["Ulefone", "RugOne", "Doogee", "Blackview", "Oukitel", "Unihertz", "AGM", "Hotwav", "Cubot", "IIIF150", "Fossibot"] as const;

/** 模型常写的近义词，统一成词表里的写法。 */
export const TAG_SYNONYMS: Readonly<Record<string, string>> = {
  新机: "新机发布", 新品: "新机发布", 发布: "新机发布", 新品发布: "新机发布", 产品发布: "新机发布", 模型发布: "新机发布",
  参数: "功能参数", 规格: "功能参数", 新功能: "功能参数", 功能: "功能参数", 产品更新: "功能参数",
  固件: "系统固件", 系统更新: "系统固件", OTA: "系统固件", 升级: "系统固件",
  众筹: "众筹促销", 促销: "众筹促销", 折扣: "众筹促销", 优惠: "众筹促销", 价格: "众筹促销",
  渠道: "渠道市场", 市场: "渠道市场", 上架: "渠道市场", 合作: "渠道市场",
  评测: "评测/上手", 上手: "评测/上手", 拆解: "评测/上手", 对比: "评测/上手", "评测/基准": "评测/上手",
  口碑: "用户口碑", 反馈: "用户口碑", 投诉: "用户口碑",
  行业: "行业动态", 动态: "行业动态", 认证: "认证/政策", 政策: "认证/政策", 监管: "认证/政策",
  rugged: "三防手机", "rugged phone": "三防手机", 三防: "三防手机", 平板: "三防平板", tablet: "三防平板",
  电池: "大电池", 夜视摄像头: "夜视", 热成像摄像头: "热成像", 对讲: "对讲机", 卫星: "卫星通信",
};

/** 网页前端展示的标签名。 */
export const TAG_DISPLAY: Readonly<Record<string, string | null>> = {
  "评测/上手": "评测",
  "认证/政策": "认证政策",
};

// ── 品牌 ────────────────────────────────────────────────────────────────────────────────

export const ENTITIES: Record<string, { name: string; displayTag: string | null; aliases: string[]; orgNames?: string[]; otherNames?: string[] }> = {
  ulefone: { name: "Ulefone（我方）", displayTag: "Ulefone", aliases: ["Ulefone", "优乐风", "Armor", "Power Armor"], orgNames: ["Ulefone"] },
  rugone: { name: "RugOne（我方）", displayTag: "RugOne", aliases: ["RugOne", "Rugone"], orgNames: ["RugOne"] },
  doogee: { name: "Doogee", displayTag: "Doogee", aliases: ["Doogee", "道格"], orgNames: ["Doogee", "DOOGEE"] },
  blackview: { name: "Blackview", displayTag: "Blackview", aliases: ["Blackview"], orgNames: ["Blackview"] },
  oukitel: { name: "Oukitel", displayTag: "Oukitel", aliases: ["Oukitel", "OUKITEL"], orgNames: ["Oukitel", "OUKITEL"] },
  unihertz: { name: "Unihertz / 8849", displayTag: "Unihertz", aliases: ["Unihertz", "8849", "Tank"], orgNames: ["Unihertz", "8849"] },
  agm: { name: "AGM", displayTag: "AGM", aliases: ["AGM", "AGM Mobile"], orgNames: ["AGM Mobile", "AGM"] },
  hotwav: { name: "Hotwav", displayTag: "Hotwav", aliases: ["Hotwav", "HOTWAV"], orgNames: ["Hotwav"] },
  cubot: { name: "Cubot", displayTag: "Cubot", aliases: ["Cubot", "CUBOT"], orgNames: ["Cubot"] },
  iiif150: { name: "IIIF150", displayTag: "IIIF150", aliases: ["IIIF150"], orgNames: ["IIIF150"] },
  fossibot: { name: "Fossibot", displayTag: "Fossibot", aliases: ["Fossibot", "FOSSiBOT"], orgNames: ["Fossibot", "FOSSiBOT"] },
};

/** 身份词典：摘要和标题里出现的品牌，原文里也必须出现，防止把一家的新机写成另一家。 */
export const IDENTITY_LEXICON: ReadonlyArray<{ id: string; name: string; patterns: RegExp[] }> = [
  { id: "ulefone", name: "Ulefone", patterns: [/ulefone|优乐风/i] },
  { id: "rugone", name: "RugOne", patterns: [/rugone/i] },
  { id: "doogee", name: "Doogee", patterns: [/doogee|道格/i] },
  { id: "blackview", name: "Blackview", patterns: [/blackview/i] },
  { id: "oukitel", name: "Oukitel", patterns: [/oukitel/i] },
  { id: "unihertz", name: "Unihertz / 8849", patterns: [/unihertz|\b8849\b/i] },
  { id: "agm", name: "AGM", patterns: [/\bAGM\b/] },
  { id: "hotwav", name: "Hotwav", patterns: [/hotwav/i] },
  { id: "cubot", name: "Cubot", patterns: [/\bcubot\b/i] },
  { id: "iiif150", name: "IIIF150", patterns: [/iiif150/i] },
  { id: "fossibot", name: "Fossibot", patterns: [/fossibot/i] },
];

/** 这些域名上的文章，发布方就是对应品牌。 */
export const PUBLISHER_DOMAINS: ReadonlyArray<{ entityId: string; domains: readonly string[] }> = [
  { entityId: "ulefone", domains: ["ulefone.com"] },
  { entityId: "rugone", domains: ["rugone.com"] },
  { entityId: "doogee", domains: ["doogee.cc"] },
  { entityId: "blackview", domains: ["blackview.hk"] },
  { entityId: "oukitel", domains: ["oukitel.com"] },
  { entityId: "unihertz", domains: ["unihertz.com"] },
  { entityId: "agm", domains: ["agmmobile.com"] },
  { entityId: "hotwav", domains: ["hotwav.com"] },
  { entityId: "cubot", domains: ["cubot.net"] },
  { entityId: "iiif150", domains: ["iiif150.com"] },
  { entityId: "fossibot", domains: ["fossibot.com"] },
];

/** 原文里的这些写法也算提到了对应品牌。 */
export const IDENTITY_CONTEXT_ALIASES: ReadonlyArray<{ entityId: string; pattern: RegExp }> = [
  { entityId: "ulefone", pattern: /\bArmor\s+\d+|\bPower\s+Armor\b/i },
  { entityId: "unihertz", pattern: /\bTank\s+\d+/i },
];
