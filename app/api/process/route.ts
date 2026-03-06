import { createPdfArtifact } from "@/lib/catalog/artifact-store";
import { extractCatalogFromPdf } from "@/lib/catalog/pdf-extractor";
import { generateOutputPdf } from "@/lib/catalog/pdf-generator";
import {
  parsePriceWorkbook,
  resolvePriceMatch,
} from "@/lib/catalog/price-workbook";
import type {
  CatalogProduct,
  ProcessingOptions,
  ProcessingResult,
} from "@/lib/catalog/types";
import { containsChinese, translateCatalogLine } from "@/lib/catalog/translator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const defaultOptions: ProcessingOptions = {
  currency: "BRL",
  skuPattern: "[A-Z]{1,6}-\\d{2,6}[A-Z0-9]*(?:-[A-Z0-9]+)*",
  translatePdf: true,
  variantStrategy: "range",
};

function createDownloadName(originalName: string) {
  const sanitized = originalName.replace(/\.pdf$/iu, "");

  return `${sanitized || "catalogo"}-com-precos.pdf`;
}

function countTranslatedLines(
  pages: Array<{ lines: { text: string }[] }>,
) {
  let total = 0;

  for (const page of pages) {
    for (const line of page.lines) {
      const translated = translateCatalogLine(line.text);

      if (translated && translated !== line.text && containsChinese(line.text)) {
        total += 1;
      }
    }
  }

  return total;
}

export async function POST(request: Request) {
  let stage = "init";

  try {
    stage = "formData";
    const formData = await request.formData();
    const pdfFile = formData.get("catalogPdf");
    const workbookFile = formData.get("priceWorkbook");
    const skuPattern =
      String(formData.get("skuPattern") ?? defaultOptions.skuPattern).trim() ||
      defaultOptions.skuPattern;
    const currency =
      String(formData.get("currency") ?? defaultOptions.currency).trim() ||
      defaultOptions.currency;
    const translatePdf =
      String(formData.get("translatePdf") ?? String(defaultOptions.translatePdf)) ===
      "true";
    const variantStrategy = String(
      formData.get("variantStrategy") ?? defaultOptions.variantStrategy,
    ) as ProcessingOptions["variantStrategy"];

    if (!(pdfFile instanceof File) || !(workbookFile instanceof File)) {
      return Response.json(
        {
          message: "Envie um PDF de catálogo e uma planilha XLSX com SKU e preço.",
        },
        { status: 400 },
      );
    }

    stage = "read-files";
    const pdfBytes = new Uint8Array(await pdfFile.arrayBuffer());
    const workbookBytes = new Uint8Array(await workbookFile.arrayBuffer());
    stage = "parse-workbook";
    const workbookIndex = parsePriceWorkbook(workbookBytes, currency);
    stage = "extract-pdf";
    const extracted = await extractCatalogFromPdf(pdfBytes.slice(), skuPattern);
    stage = "match-prices";
    const products: CatalogProduct[] = extracted.products.map((product) => ({
      ...product,
      priceMatch: resolvePriceMatch(
        workbookIndex,
        product.normalizedSku,
        currency,
        variantStrategy,
      ),
    }));
    stage = "generate-pdf";
    const generatedPdfBytes = await generateOutputPdf(
      pdfBytes.slice(),
      extracted.pages,
      products,
      { translatePdf },
    );
    stage = "store-artifact";
    const downloadToken = await createPdfArtifact(
      generatedPdfBytes,
      createDownloadName(pdfFile.name),
    );
    const exactMatches = products.filter((product) => product.priceMatch.kind === "exact")
      .length;
    const unmatchedProducts = products.filter(
      (product) => product.priceMatch.kind === "unmatched",
    );
    stage = "build-response";
    const result: ProcessingResult = {
      fileName: createDownloadName(pdfFile.name),
      downloadUrl: `/api/download/${downloadToken}`,
      summary: {
        pageCount: extracted.pageCount,
        productCount: products.length,
        exactMatches,
        baseMatches: products.length - exactMatches - unmatchedProducts.length,
        unmatched: unmatchedProducts.length,
        translatedLines: countTranslatedLines(extracted.pages),
      },
      workbook: workbookIndex.summary,
      products: products.map((product) => ({
        ...product,
        previewFields: product.previewFields.map((field) => ({
          ...field,
          translated: field.translated,
        })),
      })),
      unmatchedSkus: unmatchedProducts.map((product) => product.sku),
    };

    return Response.json(result);
  } catch (error) {
    console.error("process route failed", {
      stage,
      error,
    });

    const message =
      error instanceof Error
        ? `${error.message} [stage:${stage}]`
        : "Não foi possível processar os arquivos enviados.";

    return Response.json({ message }, { status: 500 });
  }
}
