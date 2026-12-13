// The /specs table's written form (lib/spec-format.ts), on values the model actually returned: vague
// adjectives, connectivity read as a chip, a coupon read as a price, an untranslated English sentence, a
// system-update changelog read as hardware, and the same brand spelled two ways.
import assert from "node:assert/strict";
import { test } from "node:test";
import { normDevice, normField, normStatus } from "@aihot/backend/lib/spec-format";
import { cleanDevices } from "@aihot/backend/editorial/specs";

test("units, spacing and separators follow one form", () => {
  assert.equal(normField("battery", "10000mAh"), "10,000 mAh");
  assert.equal(normField("battery", "20,000mAh"), "20,000 mAh");
  assert.equal(normField("battery", "5000mAh 典型容量"), "5,000 mAh 典型容量");
  assert.equal(normField("ram", "12GB"), "12 GB");
  assert.equal(normField("display", "6.72-inch 120Hz display"), "6.72 英寸 120 Hz display");
  assert.equal(normField("display", "6.56英寸 HD+ 90Hz"), "6.56 英寸 HD+ 90 Hz");
  assert.equal(normField("charging", "33W 有线充电，18W 无线充电"), "33 W 有线充电，18 W 无线充电");
  assert.equal(normField("camera", "64MP 主摄; 8MP 前置"), "64 MP 主摄；8 MP 前置");
  assert.equal(normField("thermal", "512×384，25FPS，-20°C ~ 150°C"), "512×384，25 FPS，-20 °C 至 150 °C");
  assert.equal(normField("body", "厚 8.45mm，约 195g"), "厚 8.45 mm，约 195 g");
  assert.equal(normField("features", "高达 128dB 扬声器"), "128 dB 扬声器");
});

test("values that carry nothing become empty", () => {
  assert.equal(normField("battery", "大容量电池"), null);
  assert.equal(normField("battery", "长续航电池"), null);
  assert.equal(normField("body", "轻量机身"), null);
  assert.equal(normField("chip", "5G 连接"), null);
  assert.equal(normField("price", "优惠码 N2SMALL10 可省 $10"), null);
  assert.equal(normField("price", "$200-Level"), null);
  assert.equal(normField("body", "surprisingly slim and practical design for a rugged device"), null);
  assert.equal(normField("camera", "夜视"), null);
  assert.equal(normField("price", "$430"), "$430");
  assert.equal(normField("thermal", "独特的热成像相机"), "独特的热成像相机");
});

test("status comes from the fixed list", () => {
  assert.equal(normStatus("展会展示；即将上市"), "即将上市");
  assert.equal(normStatus("预售中"), "预售");
  assert.equal(normStatus("Launched"), "已发布");
  assert.equal(normStatus("—"), null);
  assert.equal(normStatus("系统更新"), "系统更新");
});

test("a device is written the same way whatever article it came from", () => {
  const d = normDevice({ brand: "Doogee", model: "DOOGEE Note57 Lite 三防手机", kind: "手机", status: "展出", battery: "6150mAh", body: "轻薄" })!;
  assert.equal(d.brand, "DOOGEE");
  assert.equal(d.model, "Note57 Lite");
  assert.equal(d.status, "展会展示");
  assert.equal(d.battery, "6,150 mAh");
  assert.equal(d.body, null);
  assert.equal(normDevice({ brand: "AGM", model: "  " }), null);
});

test("a system update keeps only the version and the price", () => {
  const d = normDevice({
    brand: "Unihertz", model: "Titan 2", kind: "手机", status: "系统更新",
    os: "安全补丁更新至 20260305", price: "USD 489.99",
    display: "副屏优化：新增副屏主开关", charging: "充电机制优化：80% 时切换慢充", features: "Alt 键唤醒屏幕",
  })!;
  assert.equal(d.os, "安全补丁更新至 20260305");
  assert.equal(d.price, "USD 489.99");
  assert.equal(d.display, null);
  assert.equal(d.charging, null);
  assert.equal(d.features, null);
});

test("one article naming a device twice keeps it once", () => {
  const out = cleanDevices([
    { brand: "AGM", model: "G3 Pro", kind: "手机", battery: "10000mAh" },
    { brand: "agm", model: "AGM G3-Pro", kind: "手机", battery: "10,000 mAh" },
    { brand: "AGM", kind: "手机" },
  ]);
  assert.equal(out.length, 1);
  assert.equal(out[0]!.battery, "10,000 mAh");
});

test("Plus models, phone and tablet remain distinct at extraction", () => {
  const rows = cleanDevices(["Armor 34 Pro", "Armor 34 Pro+", "Armor 34 Pro＋"].map(model =>
    ({ brand: "Ulefone", model, kind: "手机", battery: "11000mAh" })));
  assert.equal(rows.length, 2);
  assert.equal(rows[1]?.model, "Armor 34 Pro+");
  assert.equal(cleanDevices([{brand:"A", model:"X1", kind:"手机"}, {brand:"A", model:"X1", kind:"平板"}]).length, 2);
});

test("ambiguous headphone availability stays unknown", () => {
  assert.equal(normField("headphoneJack", "未说明是否支持"), null);
  assert.equal(normField("headphoneJack", "支持 3.5 mm 接口"), "有");
  assert.equal(normField("headphoneJack", "不支持"), "无");
});

test("a filled field keeps its own source and conflicting dimensions are surfaced", async () => {
  const { projectSpecs } = await import("@aihot/backend/publication/specs");
  const source = (day: string, model: string, fields: Record<string,string>) => ({
    article_id: day, title: "新闻", published_at: new Date(day), extracted_at: new Date(day),
    devices: [{brand: "DOOGEE", model, kind: "手机", ...fields}],
  });
  const out = projectSpecs([
    source("2026-12-13", "Note 80 Max", {display:"7.2 英寸窄边框主屏；1.8 英寸智能背屏"}),
    source("2026-11-11", "Note80 Max", {battery:"8000mAh", display:"7.14 英寸，120 Hz"}),
    source("2026-11-01", "Note80 Max+", {battery:"10000mAh"}),
  ]);
  assert.equal(out.devices.length, 2);
  const first = out.devices[0]!;
  assert.equal(first.fields.battery, "8,000 mAh");
  assert.equal(first.sources?.battery?.articleId, "2026-11-11");
  assert.equal(first.conflicts?.display?.source.articleId, "2026-11-11");
  assert.equal(first.conflicts?.battery, undefined);
  const similar = projectSpecs([
    source("2026-11-12", "A", {display:"6.38 英寸 16:10", battery:"6500mAh"}),
    source("2026-11-11", "A", {display:"6.38 英寸，16:10", battery:"6,500 mAh"}),
  ]);
  assert.equal(similar.devices[0]!.conflicts, undefined);
});
