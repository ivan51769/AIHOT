import { specDeviceKey, specDisagrees, type SpecClaim, type SpecField, type SpecRow, type SpecSource } from "@aihot/contracts/site";
import { DEVICE_SPECS, SPEC_COLUMNS, type DeviceSpec, type SpecKey } from "./data.ts";

type Proof = { source: SpecSource; other?: SpecClaim; official?: string; auto?: boolean };
export type Row = DeviceSpec & {
  proof: Partial<Record<SpecField, Proof>>;
  auto: boolean;
  review: boolean;
  sparse: boolean;
};

const NEEDS_DIGIT = new Set<SpecKey>(["chip", "display", "ram", "virtualRam", "storage", "battery", "camera", "body", "price"]);
const MIN_AUTO_FIELDS = 3;
const keys = ["status", ...SPEC_COLUMNS.map(c => c.key)] as const;

function useful(key: SpecField, value: string | undefined) {
  if (!value || value === "—") return false;
  if (key === "status") return true;
  if (NEEDS_DIGIT.has(key) && !/\d/.test(value)) return false;
  if (key === "chip" && /^(?:支持\s*)?[45]G\b/i.test(value)) return false;
  if (key === "price" && /优惠码|可省|折扣码|coupon|立减/i.test(value)) return false;
  return true;
}

/** Compare dates per field. An article that mentions one number cannot re-date an entire row. */
export function mergeSpecs(auto: SpecRow[]): Row[] {
  const rows = new Map<string, Row>();
  const brands = new Map<string, string>();
  const manual = new Set<string>();
  for (const d of DEVICE_SPECS) {
    const id = specDeviceKey(d.brand, d.model, d.kind);
    const row: Row = { ...d, auto: false, sparse: false, review: false, proof: {} };
    for (const key of keys) if (d[key] && d[key] !== "—") row.proof[key] = { source: d.source };
    if (d.brand === "AGM" && d.model === "G2 Guardian" && row.proof.chip) {
      row.proof.chip.official = "https://www.agmmobile.com/products/agm-g2-guardian-5g-unlocked-rugged-smartphone";
    }
    rows.set(id, row);
    manual.add(id);
    brands.set(d.brand.toLowerCase(), d.brand);
  }
  for (const r of auto) {
    if (!r.source?.articleId || !r.model.trim() || !r.brand.trim()) continue;
    const id = specDeviceKey(r.brand, r.model, r.kind);
    const brand = brands.get(r.brand.trim().toLowerCase()) ?? r.brand.trim();
    brands.set(brand.toLowerCase(), brand);
    const row: Row = rows.get(id) ?? {
      brand, model: r.model.trim(), kind: r.kind, status: "—", source: r.source,
      auto: true, review: false, sparse: false, proof: {},
    };
    if ((r.source.date ?? "") > (row.source.date ?? "")) row.source = r.source;
    for (const key of keys) {
      const next = (key === "status" ? r.status : r.fields?.[key])?.trim();
      if (!next || !useful(key, next)) continue;
      const source = r.sources?.[key] ?? r.source;
      const previous = row.proof[key];
      const earlier = row[key];
      const lead = !previous || (!previous.official && (source.date ?? "") > (previous.source.date ?? ""));
      const proof: Proof = lead ? { source, auto: true } : previous;
      if (lead) row[key] = next;
      const choices = [
        lead && previous && earlier ? { value: earlier, source: previous.source } : { value: next, source },
        r.conflicts?.[key], previous?.other,
      ];
      const other = choices.find(c => c?.source.articleId && specDisagrees(key, row[key]!, c.value));
      if (other) { proof.other = other; row.review = true; }
      row.proof[key] = proof;
    }
    const count = SPEC_COLUMNS.filter(c => row[c.key]).length;
    if (!count && !manual.has(id)) continue;
    row.auto = Object.values(row.proof).some(p => p?.auto);
    row.sparse = !manual.has(id) && count < MIN_AUTO_FIELDS;
    rows.set(id, row);
  }
  return [...rows.values()];
}
