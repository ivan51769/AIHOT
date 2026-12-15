import type { Db } from "@aihot/backend/db";

/** 五个同等覆盖的核心品牌 */
export const VOC_BRANDS = ["ulefone", "rugone", "blackview", "oukitel", "doogee"] as const;
export type VocBrand = (typeof VOC_BRANDS)[number];

export const VOC_BRAND_LABELS: Record<VocBrand, string> = {
  ulefone: "Ulefone",
  rugone: "RugOne",
  blackview: "Blackview",
  oukitel: "Oukitel",
  doogee: "Doogee",
};

export interface ModelCatalogEntry {
  readonly id: string;
  readonly brand: VocBrand;
  readonly series: string;
  readonly modelName: string;
  readonly aliases: readonly string[];
  readonly asinMap: Readonly<Record<string, readonly string[]>>;
  readonly isActive: boolean;
}

/**
 * 五品牌主力在售 + 近 12 个月新品精确型号词典（合计 38 款，五品牌同等覆盖）。
 * 其余未列入精确型号但明确提及品牌的评论归入 attribution_level = 'brand_only'。
 */
export const DEFAULT_MODEL_CATALOG: readonly ModelCatalogEntry[] = [
  // Ulefone（12 款：旗舰 Armor / Mini / Note / Pad）
  {
    id: "ulefone:armor-28-ultra",
    brand: "ulefone",
    series: "Armor",
    modelName: "Armor 28 Ultra",
    aliases: ["Ulefone Armor 28 Ultra", "Armor 28 Ultra Thermal", "Armor 28 Ultra 5G", "Armor28 Ultra"],
    asinMap: { US: ["B0DT5A28U1"], DE: ["B0DT5A28DE"] },
    isActive: true,
  },
  {
    id: "ulefone:armor-28-pro",
    brand: "ulefone",
    series: "Armor",
    modelName: "Armor 28 Pro",
    aliases: ["Ulefone Armor 28 Pro", "Armor 28 Pro 5G", "Armor28 Pro"],
    asinMap: {},
    isActive: true,
  },
  {
    id: "ulefone:armor-29-ultra",
    brand: "ulefone",
    series: "Armor",
    modelName: "Armor 29 Ultra",
    aliases: ["Ulefone Armor 29 Ultra", "Armor 29 Ultra 5G"],
    asinMap: {},
    isActive: true,
  },
  {
    id: "ulefone:armor-29-pro",
    brand: "ulefone",
    series: "Armor",
    modelName: "Armor 29 Pro",
    aliases: ["Ulefone Armor 29 Pro", "Armor 29 Pro Thermal"],
    asinMap: {},
    isActive: true,
  },
  {
    id: "ulefone:armor-30-pro",
    brand: "ulefone",
    series: "Armor",
    modelName: "Armor 30 Pro",
    aliases: ["Ulefone Armor 30 Pro", "Armor 30 Pro 5G"],
    asinMap: {},
    isActive: true,
  },
  {
    id: "ulefone:armor-34-pro",
    brand: "ulefone",
    series: "Armor",
    modelName: "Armor 34 Pro",
    aliases: ["Ulefone Armor 34 Pro", "Armor 34 Pro 5G", "Armor34 Pro"],
    asinMap: {},
    isActive: true,
  },
  {
    id: "ulefone:armor-27-pro",
    brand: "ulefone",
    series: "Armor",
    modelName: "Armor 27 Pro",
    aliases: ["Ulefone Armor 27 Pro", "Armor 27T Pro", "Armor 27 Pro 5G"],
    asinMap: {},
    isActive: true,
  },
  {
    id: "ulefone:armor-26-ultra",
    brand: "ulefone",
    series: "Armor",
    modelName: "Armor 26 Ultra",
    aliases: ["Ulefone Armor 26 Ultra", "Armor 26 Ultra Walkie-Talkie", "Armor 26 Ultra 5G"],
    asinMap: {},
    isActive: true,
  },
  {
    id: "ulefone:armor-25t-pro",
    brand: "ulefone",
    series: "Armor",
    modelName: "Armor 25T Pro",
    aliases: ["Ulefone Armor 25T Pro", "Armor 25T", "Armor25T Pro"],
    asinMap: {},
    isActive: true,
  },
  {
    id: "ulefone:armor-24",
    brand: "ulefone",
    series: "Armor",
    modelName: "Armor 24",
    aliases: ["Ulefone Armor 24", "Armor24"],
    asinMap: {},
    isActive: true,
  },
  {
    id: "ulefone:armor-mini-20-pro",
    brand: "ulefone",
    series: "Armor Mini",
    modelName: "Armor Mini 20 Pro",
    aliases: ["Ulefone Armor Mini 20 Pro", "Armor Mini 20T Pro", "Armor Mini 20"],
    asinMap: {},
    isActive: true,
  },
  {
    id: "ulefone:armor-x31-pro",
    brand: "ulefone",
    series: "Armor X",
    modelName: "Armor X31 Pro",
    aliases: ["Ulefone Armor X31 Pro", "Armor X31", "Armor X32 Pro"],
    asinMap: {},
    isActive: true,
  },

  // RugOne（5 款：自有子品牌主力）
  {
    id: "rugone:xever-7",
    brand: "rugone",
    series: "Xever",
    modelName: "Xever 7",
    aliases: ["RugOne Xever 7", "Rugone Xever 7", "Xever7"],
    asinMap: {},
    isActive: true,
  },
  {
    id: "rugone:xever-7-pro",
    brand: "rugone",
    series: "Xever",
    modelName: "Xever 7 Pro",
    aliases: ["RugOne Xever 7 Pro", "Rugone Xever 7 Pro", "Xever 7 Pro 5G"],
    asinMap: {},
    isActive: true,
  },
  {
    id: "rugone:xever-7-ultra",
    brand: "rugone",
    series: "Xever",
    modelName: "Xever 7 Ultra",
    aliases: ["RugOne Xever 7 Ultra", "Rugone Xever 7 Ultra"],
    asinMap: {},
    isActive: true,
  },
  {
    id: "rugone:xever-5",
    brand: "rugone",
    series: "Xever",
    modelName: "Xever 5",
    aliases: ["RugOne Xever 5", "Rugone Xever 5"],
    asinMap: {},
    isActive: true,
  },
  {
    id: "rugone:xever-mini",
    brand: "rugone",
    series: "Xever",
    modelName: "Xever Mini",
    aliases: ["RugOne Xever Mini", "Rugone Xever Mini"],
    asinMap: {},
    isActive: true,
  },

  // Blackview（7 款：核心竞品 TOP 机型）
  {
    id: "blackview:bv9300-pro",
    brand: "blackview",
    series: "BV",
    modelName: "BV9300 Pro",
    aliases: ["Blackview BV9300 Pro", "BV 9300 Pro", "BV9300"],
    asinMap: {},
    isActive: true,
  },
  {
    id: "blackview:bv8900-pro",
    brand: "blackview",
    series: "BV",
    modelName: "BV8900 Pro",
    aliases: ["Blackview BV8900 Pro", "BV8900"],
    asinMap: {},
    isActive: true,
  },
  {
    id: "blackview:bl9000-pro",
    brand: "blackview",
    series: "BL",
    modelName: "BL9000 Pro",
    aliases: ["Blackview BL9000 Pro", "BL 9000 Pro", "BL9000"],
    asinMap: {},
    isActive: true,
  },
  {
    id: "blackview:bl8000",
    brand: "blackview",
    series: "BL",
    modelName: "BL8000",
    aliases: ["Blackview BL8000", "BL 8000 5G"],
    asinMap: {},
    isActive: true,
  },
  {
    id: "blackview:bl7000",
    brand: "blackview",
    series: "BL",
    modelName: "BL7000",
    aliases: ["Blackview BL7000", "BL 7000 5G"],
    asinMap: {},
    isActive: true,
  },
  {
    id: "blackview:bv6200-pro",
    brand: "blackview",
    series: "BV",
    modelName: "BV6200 Pro",
    aliases: ["Blackview BV6200 Pro", "BV6200 Plus", "BV6200"],
    asinMap: {},
    isActive: true,
  },
  {
    id: "blackview:active-10-pro",
    brand: "blackview",
    series: "Active",
    modelName: "Active 10 Pro",
    aliases: ["Blackview Active 10 Pro", "Active 10 Pro 5G"],
    asinMap: {},
    isActive: true,
  },

  // Oukitel（7 款：核心竞品 TOP 机型）
  {
    id: "oukitel:wp35",
    brand: "oukitel",
    series: "WP",
    modelName: "WP35",
    aliases: ["Oukitel WP35", "Oukitel WP35 Pro", "WP 35 5G", "WP35 S"],
    asinMap: {},
    isActive: true,
  },
  {
    id: "oukitel:wp33-pro",
    brand: "oukitel",
    series: "WP",
    modelName: "WP33 Pro",
    aliases: ["Oukitel WP33 Pro", "WP 33 Pro"],
    asinMap: {},
    isActive: true,
  },
  {
    id: "oukitel:wp30-pro",
    brand: "oukitel",
    series: "WP",
    modelName: "WP30 Pro",
    aliases: ["Oukitel WP30 Pro", "WP 30 Pro"],
    asinMap: {},
    isActive: true,
  },
  {
    id: "oukitel:wp39",
    brand: "oukitel",
    series: "WP",
    modelName: "WP39",
    aliases: ["Oukitel WP39", "Oukitel WP39 Pro", "WP 39 5G"],
    asinMap: {},
    isActive: true,
  },
  {
    id: "oukitel:wp100-titan",
    brand: "oukitel",
    series: "WP",
    modelName: "WP100 Titan",
    aliases: ["Oukitel WP100 Titan", "WP100", "WP 100 Titan"],
    asinMap: {},
    isActive: true,
  },
  {
    id: "oukitel:wp55-pro",
    brand: "oukitel",
    series: "WP",
    modelName: "WP55 Pro",
    aliases: ["Oukitel WP55 Pro", "WP55", "WP55 Ultra"],
    asinMap: {},
    isActive: true,
  },
  {
    id: "oukitel:rt7-titan",
    brand: "oukitel",
    series: "RT",
    modelName: "RT7 Titan",
    aliases: ["Oukitel RT7 Titan", "RT7 Titan 5G"],
    asinMap: {},
    isActive: true,
  },

  // Doogee（7 款：核心竞品 TOP 机型，与另外 4 品牌同等覆盖）
  {
    id: "doogee:v40-pro",
    brand: "doogee",
    series: "V",
    modelName: "V40 Pro",
    aliases: ["Doogee V40 Pro", "DOOGEE V40 Pro", "V40 Pro 5G"],
    asinMap: {},
    isActive: true,
  },
  {
    id: "doogee:v31-gt",
    brand: "doogee",
    series: "V",
    modelName: "V31 GT",
    aliases: ["Doogee V31 GT", "DOOGEE V31 GT", "V31GT"],
    asinMap: {},
    isActive: true,
  },
  {
    id: "doogee:v30-pro",
    brand: "doogee",
    series: "V",
    modelName: "V30 Pro",
    aliases: ["Doogee V30 Pro", "DOOGEE V30 Pro", "Doogee V30", "DOOGEE V30"],
    asinMap: {},
    isActive: true,
  },
  {
    id: "doogee:v-max-plus",
    brand: "doogee",
    series: "V Max",
    modelName: "V Max Plus",
    aliases: ["Doogee V Max Plus", "DOOGEE V Max Plus", "V Max Pro", "V Max S"],
    asinMap: {},
    isActive: true,
  },
  {
    id: "doogee:s200",
    brand: "doogee",
    series: "S",
    modelName: "S200",
    aliases: ["Doogee S200", "DOOGEE S200", "Doogee S200 Plus", "Doogee S200 X"],
    asinMap: {},
    isActive: true,
  },
  {
    id: "doogee:s118-pro",
    brand: "doogee",
    series: "S",
    modelName: "S118 Pro",
    aliases: ["Doogee S118 Pro", "DOOGEE S118 Pro", "Doogee S118"],
    asinMap: {},
    isActive: true,
  },
  {
    id: "doogee:blade-10-ultra",
    brand: "doogee",
    series: "Blade",
    modelName: "Blade 10 Ultra",
    aliases: ["Doogee Blade 10 Ultra", "DOOGEE Blade 10 Pro", "Blade 10 Max"],
    asinMap: {},
    isActive: true,
  },
];

export function normalizeBrand(raw: string | null | undefined): VocBrand | null {
  if (!raw) return null;
  const cleaned = raw.trim().toLowerCase();
  if (cleaned === "ulefone") return "ulefone";
  if (cleaned === "rugone" || cleaned === "rug one" || cleaned === "rug-one") return "rugone";
  if (cleaned === "blackview") return "blackview";
  if (cleaned === "oukitel") return "oukitel";
  if (cleaned === "doogee") return "doogee";
  return null;
}

/** 幂等灌入五品牌精确机型词典 */
export async function seedModelCatalog(
  db: Db,
  entries: readonly ModelCatalogEntry[] = DEFAULT_MODEL_CATALOG,
): Promise<{ total: number; inserted: number; updated: number }> {
  let inserted = 0;
  let updated = 0;
  for (const entry of entries) {
    const [row] = await db<{ inserted: boolean }[]>`
      INSERT INTO voc_model_catalog (id, brand, series, model_name, aliases_json, asin_map_json, is_active)
      VALUES (
        ${entry.id},
        ${entry.brand},
        ${entry.series},
        ${entry.modelName},
        ${JSON.stringify(entry.aliases)}::jsonb,
        ${JSON.stringify(entry.asinMap)}::jsonb,
        ${entry.isActive}
      )
      ON CONFLICT (id) DO UPDATE SET
        series = EXCLUDED.series,
        model_name = EXCLUDED.model_name,
        aliases_json = EXCLUDED.aliases_json,
        asin_map_json = EXCLUDED.asin_map_json,
        is_active = EXCLUDED.is_active,
        updated_at = now()
      RETURNING (xmax = 0) AS inserted
    `;
    if (row?.inserted) inserted++;
    else updated++;
  }
  return { total: entries.length, inserted, updated };
}

export async function loadModelCatalog(db: Db): Promise<ModelCatalogEntry[]> {
  const rows = await db<{
    id: string;
    brand: VocBrand;
    series: string;
    model_name: string;
    aliases_json: string[] | string;
    asin_map_json: Record<string, string[]> | string;
    is_active: boolean;
  }[]>`
    SELECT id, brand, series, model_name, aliases_json, asin_map_json, is_active
    FROM voc_model_catalog
    WHERE is_active = true
    ORDER BY brand, model_name
  `;
  return rows.map((row) => ({
    id: row.id,
    brand: row.brand,
    series: row.series,
    modelName: row.model_name,
    aliases: typeof row.aliases_json === "string" ? JSON.parse(row.aliases_json) : (row.aliases_json ?? []),
    asinMap: typeof row.asin_map_json === "string" ? JSON.parse(row.asin_map_json) : (row.asin_map_json ?? {}),
    isActive: row.is_active,
  }));
}
