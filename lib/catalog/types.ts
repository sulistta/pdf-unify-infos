export type VariantStrategy = "range" | "min" | "max";

export interface ProcessingOptions {
  currency: string;
  skuPattern: string;
  translatePdf: boolean;
  variantStrategy: VariantStrategy;
}

export interface WorkbookPriceEntry {
  sku: string;
  normalizedSku: string;
  baseSku: string;
  priceRaw: string;
  priceValue: number | null;
  priceDisplay: string | null;
}

export interface WorkbookSummary {
  rowCount: number;
  skuColumn: string;
  priceColumn: string;
  exactSkuCount: number;
  baseSkuCount: number;
}

export interface PageLine {
  pageIndex: number;
  text: string;
  normalizedText: string;
  x: number;
  top: number;
  width: number;
  height: number;
  baseline: number;
}

export interface PriceMatch {
  kind:
    | "exact"
    | "base-uniform"
    | "base-range"
    | "base-min"
    | "base-max"
    | "unmatched";
  displayPrice: string | null;
  matchedSkus: string[];
  variantCount: number;
}

export interface PreviewField {
  original: string;
  translated: string | null;
}

export interface CatalogProduct {
  id: string;
  page: number;
  sku: string;
  normalizedSku: string;
  baseSku: string;
  anchor: {
    x: number;
    top: number;
    height: number;
    width: number;
  };
  priceLabelLine: PageLine | null;
  previewFields: PreviewField[];
  title: string | null;
  titleTranslated: string | null;
  priceMatch: PriceMatch;
}

export interface ProcessingSummary {
  pageCount: number;
  productCount: number;
  exactMatches: number;
  baseMatches: number;
  unmatched: number;
  translatedLines: number;
}

export interface ProcessingResult {
  fileName: string;
  downloadUrl: string;
  summary: ProcessingSummary;
  workbook: WorkbookSummary;
  products: CatalogProduct[];
  unmatchedSkus: string[];
}
