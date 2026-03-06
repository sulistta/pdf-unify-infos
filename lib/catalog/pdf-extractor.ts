import path from "node:path";

import type { CatalogProduct, PageLine } from "./types";
import { deriveBaseSku, normalizeSku } from "./price-workbook";
import { translateCatalogLine } from "./translator";

interface TextToken {
  text: string;
  normalizedText: string;
  x: number;
  top: number;
  width: number;
  height: number;
  baseline: number;
  pageIndex: number;
}

export interface ExtractedCatalog {
  pageCount: number;
  pages: Array<{
    width: number;
    height: number;
    lines: PageLine[];
  }>;
  products: Omit<CatalogProduct, "priceMatch">[];
}

type PdfJsModule = Awaited<typeof import("pdfjs-dist/legacy/build/pdf.mjs")>;

const globalPdfJsScope = globalThis as typeof globalThis & {
  pdfjsWorker?: {
    WorkerMessageHandler: unknown;
  };
};
let pdfJsModulePromise: Promise<PdfJsModule> | null = null;

async function loadPdfJsModule() {
  if (!pdfJsModulePromise) {
    pdfJsModulePromise = Promise.all([
      import("pdfjs-dist/legacy/build/pdf.mjs"),
      import("pdfjs-dist/legacy/build/pdf.worker.mjs"),
    ]).then(([pdfjs, pdfjsWorker]) => {
      globalPdfJsScope.pdfjsWorker ??= {
        WorkerMessageHandler: pdfjsWorker.WorkerMessageHandler,
      };

      return pdfjs;
    });
  }

  return pdfJsModulePromise;
}

function compileSkuPattern(pattern: string) {
  try {
    return new RegExp(pattern, "giu");
  } catch {
    return /[A-Z]{1,6}-\d{2,6}[A-Z0-9]*(?:-[A-Z0-9]+)*/giu;
  }
}

function startsNewField(text: string) {
  return /^(型号|品名|材质|尺寸|克重|体积|装箱数|库存|价格|MODEL|PRODUCT|MATERIAL|SIZE|WEIGHT|VOLUME|STOCK|PRICE)\b/iu.test(
    text.trim(),
  );
}

function lineCenterX(line: Pick<PageLine, "x" | "width">) {
  return line.x + line.width / 2;
}

function buildPageLine(tokens: TextToken[]) {
  const ordered = [...tokens].sort((left, right) => left.x - right.x);
  const text = ordered
    .map((token, index) => {
      const previous = ordered[index - 1];

      if (!previous) {
        return token.text;
      }

      const gap = token.x - (previous.x + previous.width);

      return `${gap > Math.max(2.5, token.height * 0.2) ? " " : ""}${token.text}`;
    })
    .join("")
    .replace(/\s{2,}/g, " ")
    .trim();
  const x = ordered[0]?.x ?? 0;
  const top = Math.min(...ordered.map((token) => token.top));
  const width = Math.max(...ordered.map((token) => token.x + token.width)) - x;
  const height = Math.max(...ordered.map((token) => token.height));
  const pageIndex = ordered[0]?.pageIndex ?? 0;
  const baseline = ordered.reduce((sum, token) => sum + token.baseline, 0) / ordered.length;

  return {
    pageIndex,
    text,
    normalizedText: normalizeSku(text),
    x,
    top,
    width,
    height,
    baseline,
  } satisfies PageLine;
}

function groupTokensIntoLines(tokens: TextToken[]) {
  const sorted = [...tokens].sort((left, right) => {
    if (Math.abs(left.baseline - right.baseline) <= 2) {
      return left.x - right.x;
    }

    return left.baseline - right.baseline;
  });

  const grouped: Array<{ baseline: number; tokens: TextToken[] }> = [];

  for (const token of sorted) {
    const existingLine = grouped.find(
      (line) => Math.abs(line.baseline - token.baseline) <= Math.max(3.5, token.height * 0.35),
    );

    if (existingLine) {
      existingLine.tokens.push(token);
      existingLine.baseline = (existingLine.baseline + token.baseline) / 2;
      continue;
    }

    grouped.push({ baseline: token.baseline, tokens: [token] });
  }

  return grouped.flatMap<PageLine>((line) => {
    const ordered = [...line.tokens].sort((left, right) => left.x - right.x);
    const segments: TextToken[][] = [];
    let currentSegment: TextToken[] = [];

    for (const token of ordered) {
      const previous = currentSegment.at(-1);

      if (!previous) {
        currentSegment.push(token);
        continue;
      }

      const gap = token.x - (previous.x + previous.width);
      const segmentThreshold = Math.max(18, previous.height * 1.8, token.height * 1.8);
      const shouldSplitField =
        gap > Math.max(7, token.height * 0.55) && startsNewField(token.text);

      if (gap > segmentThreshold || shouldSplitField) {
        segments.push(currentSegment);
        currentSegment = [token];
        continue;
      }

      currentSegment.push(token);
    }

    if (currentSegment.length) {
      segments.push(currentSegment);
    }

    return segments.map((segment) => buildPageLine(segment));
  });
}

function buildPreviewFields(anchor: PageLine, lines: PageLine[]) {
  const anchorCenter = lineCenterX(anchor);
  const nearbyLines = lines
    .filter((line) => {
      const withinVerticalBand =
        line.top >= anchor.top - 12 && line.top <= anchor.top + 170;
      const withinHorizontalBand =
        Math.abs(lineCenterX(line) - anchorCenter) <= 110 &&
        line.x >= anchor.x - 18;

      return withinVerticalBand && withinHorizontalBand;
    })
    .sort((left, right) => {
      if (Math.abs(left.top - right.top) <= 3) {
        return left.x - right.x;
      }

      return left.top - right.top;
    });

  const uniqueTexts = new Set<string>();

  return nearbyLines
    .filter((line) => {
      if (!line.text || uniqueTexts.has(line.text)) {
        return false;
      }

      uniqueTexts.add(line.text);
      return true;
    })
    .slice(0, 8)
    .map((line) => ({
      original: line.text,
      translated: translateCatalogLine(line.text),
    }));
}

function findPriceLabelLine(anchor: PageLine, lines: PageLine[]) {
  const candidates = lines
    .filter((line) => {
      const sameBlock =
        line.top >= anchor.top - 18 &&
        line.top <= anchor.top + 42 &&
        line.x >= anchor.x + 55 &&
        line.x <= anchor.x + 240;

      return sameBlock && /价格|PRICE|PREÇO/u.test(line.text);
    })
    .sort((left, right) => {
      const leftScore =
        Math.abs(left.top - anchor.top) * 3 + Math.abs(left.x - (anchor.x + 128));
      const rightScore =
        Math.abs(right.top - anchor.top) * 3 + Math.abs(right.x - (anchor.x + 128));

      return leftScore - rightScore;
    });

  return candidates[0] ?? null;
}

function inferTitle(previewFields: CatalogProduct["previewFields"]) {
  const productField = previewFields.find(
    (field) =>
      field.original.includes("品名") || field.translated?.startsWith("Produto:") === true,
  );

  if (productField) {
    return {
      title: productField.original,
      titleTranslated: productField.translated,
    };
  }

  const translated = previewFields.find((field) => field.translated);

  return {
    title: previewFields[0]?.original ?? null,
    titleTranslated: translated?.translated ?? null,
  };
}

function dedupeProducts(products: Omit<CatalogProduct, "priceMatch">[]) {
  const bySignature = new Map<string, Omit<CatalogProduct, "priceMatch">>();

  for (const product of products) {
    const signature = `${product.page}-${product.normalizedSku}-${Math.round(product.anchor.top)}`;

    if (!bySignature.has(signature)) {
      bySignature.set(signature, product);
    }
  }

  return [...bySignature.values()].sort((left, right) => {
    if (left.page === right.page) {
      return left.anchor.top - right.anchor.top;
    }

    return left.page - right.page;
  });
}

export async function extractCatalogFromPdf(
  bytes: Uint8Array,
  skuPattern: string,
): Promise<ExtractedCatalog> {
  const pdfjs = await loadPdfJsModule();
  const skuMatcher = compileSkuPattern(skuPattern);
  const standardFontsDirectory = `${path.join(
    process.cwd(),
    "node_modules/pdfjs-dist/standard_fonts",
  )}${path.sep}`;
  const loadingTask = pdfjs.getDocument({
    data: bytes.slice(),
    disableFontFace: true,
    useWorkerFetch: false,
    isEvalSupported: false,
    standardFontDataUrl: standardFontsDirectory,
  });
  const document = await loadingTask.promise;
  const pages: ExtractedCatalog["pages"] = [];
  const foundProducts: Omit<CatalogProduct, "priceMatch">[] = [];

  for (let pageIndex = 0; pageIndex < document.numPages; pageIndex += 1) {
    const page = await document.getPage(pageIndex + 1);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const tokens = (content.items as Array<Record<string, unknown>>)
      .flatMap((item) => {
        const text = String(item.str ?? "").trim();
        const transform = item.transform as number[] | undefined;
        const rawWidth = typeof item.width === "number" ? item.width : 0;

        if (!text || !transform) {
          return [];
        }

        const transformed = pdfjs.Util.transform(viewport.transform, transform);
        const height =
          Math.abs(transformed[3]) ||
          Math.abs(transformed[1]) ||
          Math.abs(transform[3]) ||
          10;
        const width = Math.max(rawWidth * viewport.scale, text.length * (height * 0.32));
        const baseline = transformed[5];
        const top = baseline - height;

        return [
          {
            text,
            normalizedText: normalizeSku(text),
            x: transformed[4],
            top,
            width,
            height,
            baseline,
            pageIndex,
          } satisfies TextToken,
        ];
      })
      .filter((token) => token.text);
    const lines = groupTokensIntoLines(tokens);

    pages.push({
      width: viewport.width,
      height: viewport.height,
      lines,
    });

    for (const line of lines) {
      skuMatcher.lastIndex = 0;
      const exactMatches = [...line.text.matchAll(skuMatcher)];

      if (!exactMatches.length) {
        continue;
      }

      for (const match of exactMatches) {
        const matchedSku = (match[0] ?? "").trim();

        if (!matchedSku) {
          continue;
        }

        const normalizedSku = normalizeSku(matchedSku);
        const previewFields = buildPreviewFields(line, lines);
        const { title, titleTranslated } = inferTitle(previewFields);

        foundProducts.push({
          id: `${pageIndex + 1}-${normalizedSku}-${Math.round(line.top)}`,
          page: pageIndex + 1,
          sku: matchedSku,
          normalizedSku,
          baseSku: deriveBaseSku(normalizedSku),
          anchor: {
            x: line.x,
            top: line.top,
            height: line.height,
            width: line.width,
          },
          priceLabelLine: findPriceLabelLine(line, lines),
          previewFields,
          title,
          titleTranslated,
        });
      }
    }
  }

  return {
    pageCount: document.numPages,
    pages,
    products: dedupeProducts(foundProducts),
  };
}
