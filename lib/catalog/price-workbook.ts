import * as XLSX from "xlsx";

import type {
  PriceMatch,
  VariantStrategy,
  WorkbookPriceEntry,
  WorkbookSummary,
} from "./types";

interface PriceWorkbookIndex {
  entries: WorkbookPriceEntry[];
  exactBySku: Map<string, WorkbookPriceEntry>;
  byBaseSku: Map<string, WorkbookPriceEntry[]>;
  summary: WorkbookSummary;
}

const skuHeaderMatchers = ["sku-子", "sku", "货号", "型号", "model", "item"];
const priceHeaderMatchers = ["销售价格", "price", "preço", "valor", "cost"];

function normalizeWhitespace(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

export function normalizeSku(rawValue: string) {
  return normalizeWhitespace(rawValue).toUpperCase();
}

export function deriveBaseSku(rawValue: string) {
  const normalized = normalizeSku(rawValue);
  const match = normalized.match(/^[A-Z]{1,6}-\d{2,6}/);

  if (match) {
    return match[0];
  }

  return normalized.split(/[\s/]/u)[0] ?? normalized;
}

function parsePriceValue(rawValue: string) {
  const normalized = normalizeWhitespace(rawValue).replace(/[R$\s]/g, "");

  if (!normalized) {
    return null;
  }

  let candidate = normalized;

  if (candidate.includes(",") && candidate.includes(".")) {
    if (candidate.lastIndexOf(",") > candidate.lastIndexOf(".")) {
      candidate = candidate.replace(/\./g, "").replace(",", ".");
    } else {
      candidate = candidate.replace(/,/g, "");
    }
  } else if (candidate.includes(",")) {
    candidate = candidate.replace(",", ".");
  }

  const value = Number(candidate);

  return Number.isFinite(value) ? value : null;
}

function formatPrice(value: number, currency: string) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
  }).format(value);
}

function normalizeHeader(value: unknown) {
  return String(value ?? "")
    .trim()
    .toLowerCase();
}

function findHeaderIndex(headers: string[], matchers: string[]) {
  const normalizedMatchers = matchers.map((matcher) => matcher.toLowerCase());

  return headers.findIndex((header) =>
    normalizedMatchers.some((matcher) => header.includes(matcher)),
  );
}

export function parsePriceWorkbook(
  bytes: Uint8Array,
  currency: string,
): PriceWorkbookIndex {
  const workbook = XLSX.read(bytes, { type: "array" });
  const sheetName = workbook.SheetNames[0];

  if (!sheetName) {
    throw new Error("A planilha não possui abas legíveis.");
  }

  const sheet = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json<Array<string | number | null>>(sheet, {
    header: 1,
    raw: false,
    defval: "",
  });

  if (!rows.length) {
    throw new Error("A planilha está vazia.");
  }

  const headerRow = rows[0].map(normalizeHeader);
  const skuIndex = findHeaderIndex(headerRow, skuHeaderMatchers);
  const priceIndex = findHeaderIndex(headerRow, priceHeaderMatchers);

  if (skuIndex === -1 || priceIndex === -1) {
    throw new Error(
      "Não foi possível identificar as colunas de SKU e preço na planilha.",
    );
  }

  const entries: WorkbookPriceEntry[] = [];
  const exactBySku = new Map<string, WorkbookPriceEntry>();
  const byBaseSku = new Map<string, WorkbookPriceEntry[]>();

  for (const row of rows.slice(1)) {
    const sku = String(row[skuIndex] ?? "").trim();
    const priceRaw = String(row[priceIndex] ?? "").trim();

    if (!sku) {
      continue;
    }

    const normalizedSku = normalizeSku(sku);
    const baseSku = deriveBaseSku(normalizedSku);
    const priceValue = parsePriceValue(priceRaw);
    const entry: WorkbookPriceEntry = {
      sku,
      normalizedSku,
      baseSku,
      priceRaw,
      priceValue,
      priceDisplay: priceValue === null ? null : formatPrice(priceValue, currency),
    };

    entries.push(entry);
    exactBySku.set(normalizedSku, entry);

    const currentGroup = byBaseSku.get(baseSku) ?? [];
    currentGroup.push(entry);
    byBaseSku.set(baseSku, currentGroup);
  }

  return {
    entries,
    exactBySku,
    byBaseSku,
    summary: {
      rowCount: entries.length,
      skuColumn: String(rows[0][skuIndex] ?? "SKU"),
      priceColumn: String(rows[0][priceIndex] ?? "Preço"),
      exactSkuCount: exactBySku.size,
      baseSkuCount: byBaseSku.size,
    },
  };
}

export function resolvePriceMatch(
  index: PriceWorkbookIndex,
  normalizedSku: string,
  currency: string,
  variantStrategy: VariantStrategy,
): PriceMatch {
  const exactMatch = index.exactBySku.get(normalizedSku);

  if (exactMatch?.priceDisplay) {
    return {
      kind: "exact",
      displayPrice: exactMatch.priceDisplay,
      matchedSkus: [exactMatch.sku],
      variantCount: 1,
    };
  }

  const baseSku = deriveBaseSku(normalizedSku);
  const grouped = index.byBaseSku.get(baseSku) ?? [];
  const numericEntries = grouped.filter(
    (entry): entry is WorkbookPriceEntry & { priceValue: number; priceDisplay: string } =>
      entry.priceValue !== null && entry.priceDisplay !== null,
  );

  if (!numericEntries.length) {
    return {
      kind: "unmatched",
      displayPrice: null,
      matchedSkus: [],
      variantCount: 0,
    };
  }

  const uniqueValues = [...new Set(numericEntries.map((entry) => entry.priceValue))].sort(
    (left, right) => left - right,
  );

  if (uniqueValues.length === 1) {
    return {
      kind: "base-uniform",
      displayPrice: formatPrice(uniqueValues[0], currency),
      matchedSkus: numericEntries.map((entry) => entry.sku),
      variantCount: numericEntries.length,
    };
  }

  if (variantStrategy === "min") {
    return {
      kind: "base-min",
      displayPrice: formatPrice(uniqueValues[0], currency),
      matchedSkus: numericEntries.map((entry) => entry.sku),
      variantCount: numericEntries.length,
    };
  }

  if (variantStrategy === "max") {
    return {
      kind: "base-max",
      displayPrice: formatPrice(uniqueValues.at(-1) ?? uniqueValues[0], currency),
      matchedSkus: numericEntries.map((entry) => entry.sku),
      variantCount: numericEntries.length,
    };
  }

  return {
    kind: "base-range",
    displayPrice: `${formatPrice(uniqueValues[0], currency)} - ${formatPrice(
      uniqueValues.at(-1) ?? uniqueValues[0],
      currency,
    )}`,
    matchedSkus: numericEntries.map((entry) => entry.sku),
    variantCount: numericEntries.length,
  };
}

export type { PriceWorkbookIndex };
