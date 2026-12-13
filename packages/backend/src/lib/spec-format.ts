// One written form for the /specs table's machine-read values (industry/prompts/spec-extract.md, section 三):
// a space between a number and its unit, one spelling per unit and per brand, "；" between items, a status
// from a fixed list, and no value that is only an adjective. Used when a device is extracted and again when
// stored rows are read, so rows read under older rules show the same way.

export type SpecDevice = Record<string, string | null | undefined>;

const BRANDS = ["AGM", "Ulefone", "DOOGEE", "Unihertz", "Blackview", "FOSSiBOT", "CUBOT", "Oukitel", "RugOne", "Hotwav", "IIIF150", "Conquest", "Crosscall", "Cat"];
const BRAND_BY_KEY = new Map(BRANDS.map((b) => [b.toLowerCase(), b]));

export const SPEC_STATUSES = ["已发布", "在售", "预售", "预热", "曝光", "展会展示", "即将上市", "众筹中", "降价", "系统更新"] as const;
// First match wins: "展会展示；即将上市" is 即将上市, "预售中" is 预售.
const STATUS_RULES: Array<[RegExp, (typeof SPEC_STATUSES)[number]]> = [
  [/系统更新|固件|OTA|update/i, "系统更新"],
  [/即将|下月|coming soon|upcoming/i, "即将上市"],
  [/众筹|kickstarter|indiegogo/i, "众筹中"],
  [/预售|pre-?order/i, "预售"],
  [/降价|调价|折扣|price (cut|drop)/i, "降价"],
  [/预热|teaser/i, "预热"],
  [/曝光|泄露|leak/i, "曝光"],
  [/展会|展出|展示|MWC|CES|IFA|expo/i, "展会展示"],
  [/在售|开售|上架|发售|on sale|available/i, "在售"],
  [/发布|推出|launch|announce|release/i, "已发布"],
];

/** Fields that hold a measurement: a value with no digit in it ("长续航电池", "轻量机身") says nothing. */
const NEEDS_DIGIT = new Set(["chip", "display", "ram", "virtualRam", "storage", "battery", "camera", "body", "price"]);
const VALUE_FIELDS = ["chip", "display", "ram", "virtualRam", "storage", "battery", "charging", "camera", "thermal", "headphoneJack", "protection", "features", "body", "os", "price"] as const;
/** What a system-update article can say about a device: the rest of a changelog is not hardware. */
const UPDATE_FIELDS = new Set(["os", "price"]);
const MAX_FEATURES = 6;

export function normBrand(brand: string): string {
  const b = brand.trim().replace(/\s+/g, " ");
  return BRAND_BY_KEY.get(b.toLowerCase()) ?? b;
}

export function normModel(model: string, brand: string): string {
  let m = model.normalize("NFKC").trim().replace(/\s+/g, " ");
  if (m.toLowerCase().startsWith(`${brand.toLowerCase()} `)) m = m.slice(brand.length + 1).trim();
  return m.replace(/\s*(三防手机|三防平板|手机|平板|rugged (smart)?phone|rugged tablet)$/i, "").trim();
}

export function normStatus(status: string | null | undefined): string | null {
  if (!status) return null;
  for (const [re, s] of STATUS_RULES) if (re.test(status)) return s;
  return null;
}

/** Units, separators and spacing, the same for every field. */
export function normText(v: string): string {
  return v
    .replace(/[;；]\s*/g, "；")
    .replace(/\s*[,，]\s*(?=\D)/g, "，")
    .replace(/(\d(?:\.\d+)?)\s*-?\s*(?:英寸|inches|inch|寸|″|")/gi, "$1 英寸")
    .replace(/(\d)\s*mah\b/gi, "$1 mAh")
    .replace(/(\d)\s*gb\b/gi, "$1 GB")
    .replace(/(\d)\s*tb\b/gi, "$1 TB")
    .replace(/(\d)\s*mp\b/gi, "$1 MP")
    .replace(/(\d)\s*hz\b/gi, "$1 Hz")
    .replace(/(\d)\s*fps\b/gi, "$1 FPS")
    .replace(/(\d)\s*mm\b/gi, "$1 mm")
    .replace(/(\d)\s*W(?![A-Za-z])/g, "$1 W")
    .replace(/(\d)\s*dB\b/gi, "$1 dB")
    .replace(/(\d)\s*°\s*C\b/g, "$1 °C")
    .replace(/(\d|°C)\s*(?:~|～|到)\s*(?=-?\d)/g, "$1 至 ")
    .replace(/(?:高达|最高可达|最高达|最高)\s*/g, "")
    .replace(/[。.]$/, "")
    .replace(/[ \t]+/g, " ")
    .trim();
}

const thousands = (n: string) => n.replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/** A field's value in the written form, or null when it carries nothing worth a cell. */
export function normField(key: string, raw: string | null | undefined): string | null {
  if (!raw) return null;
  let v = normText(String(raw));
  if (!v) return null;
  if (NEEDS_DIGIT.has(key) && !/\d/.test(v)) return null;
  switch (key) {
    case "battery":
      v = v.replace(/(\d[\d,]*)\s*mAh/g, (_m, n: string) => `${thousands(n.replace(/,/g, ""))} mAh`);
      break;
    case "chip":
      if (/^[45]G\b/i.test(v) || /^(支持\s*)?[45]G(\s*(连接|网络|网络支持))?$/i.test(v)) return null;
      break;
    case "body":
      v = v.replace(/(\d)\s*g\b/g, "$1 g");
      break;
    case "charging":
      if (!/\d|type-?c|无线|wireless|反向/i.test(v)) return null;
      break;
    case "thermal":
      if (!/\d|FLIR|Lepton|热成像|thermal/i.test(v)) return null;
      break;
    case "price":
      if (/优惠码|折扣码|coupon|可省|立减|档位|level/i.test(v)) return null;
      break;
    case "headphoneJack":
      if (/未说明|未提及|不确定|未知|不详|unknown|unspecified|not specified/i.test(v)) return null;
      if (/\bno\b|without|无|没有|不支持|取消|不含/i.test(v)) return "无";
      return /\byes\b|^有$|支持|配备|带有|保留|3\.5\s*mm/i.test(v) ? "有" : null;
    case "features":
      v = v.split("；").map((x) => x.trim()).filter(Boolean).slice(0, MAX_FEATURES).join("；");
      break;
  }
  // A value still written as an English sentence ("surprisingly slim and practical design") was not translated.
  if (/^[A-Za-z ,'-]{24,}$/.test(v)) return null;
  return v || null;
}

/** A device in the written form; brand and model must survive, everything else may become null. */
export function normDevice<T extends SpecDevice>(d: T): T | null {
  if (!d.brand || !d.model) return null;
  const brand = normBrand(d.brand);
  const model = normModel(d.model, brand);
  if (!model) return null;
  const status = normStatus(d.status);
  const out: SpecDevice = { ...d, brand, model, status };
  for (const k of VALUE_FIELDS) {
    const v = normField(k, d[k]);
    out[k] = status === "系统更新" && !UPDATE_FIELDS.has(k) ? null : v;
  }
  return out as T;
}
