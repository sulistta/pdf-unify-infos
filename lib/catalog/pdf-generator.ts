import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

import type { CatalogProduct, PageLine } from "./types";
import { toPdfSafeText, translateCatalogLine } from "./translator";

interface PdfGenerationOptions {
  translatePdf: boolean;
}

interface FittedText {
  size: number;
  text: string;
  width: number;
}

interface ProductPanel {
  height: number;
  leftX: number;
  priceX: number;
  top: number;
  width: number;
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(Math.max(value, minimum), maximum);
}

function fitText(
  font: Awaited<ReturnType<PDFDocument["embedFont"]>>,
  text: string,
  preferredSize: number,
  maxWidth: number,
) {
  let size = preferredSize;
  let width = font.widthOfTextAtSize(text, size);

  while (size > 7 && width > maxWidth) {
    size -= 0.5;
    width = font.widthOfTextAtSize(text, size);
  }

  if (width <= maxWidth) {
    return {
      size,
      text,
      width,
    } satisfies FittedText;
  }

  let truncatedBase = text;

  while (truncatedBase.length > 4) {
    truncatedBase = truncatedBase.slice(0, -1).trimEnd();
    const candidate = `${truncatedBase}...`;
    width = font.widthOfTextAtSize(candidate, size);

    if (width <= maxWidth) {
      return {
        size,
        text: candidate,
        width,
      } satisfies FittedText;
    }
  }

  return null;
}

function drawLineText(
  page: Awaited<ReturnType<PDFDocument["getPages"]>>[number],
  pageHeight: number,
  font: Awaited<ReturnType<PDFDocument["embedFont"]>>,
  text: string,
  x: number,
  top: number,
  preferredSize: number,
  maxWidth: number,
  color: ReturnType<typeof rgb>,
) {
  const safeText = toPdfSafeText(text);

  if (!safeText) {
    return null;
  }

  const fitted = fitText(font, safeText, preferredSize, maxWidth);

  if (!fitted) {
    return null;
  }

  page.drawText(fitted.text, {
    x,
    y: pageHeight - top - fitted.size,
    size: fitted.size,
    font,
    color,
  });

  return fitted;
}

function lineIntersectsPanel(line: PageLine, panel: ProductPanel) {
  return (
    line.x + line.width >= panel.leftX - 6 &&
    line.x <= panel.leftX + panel.width + 6 &&
    line.top + line.height >= panel.top - 4 &&
    line.top <= panel.top + panel.height + 4
  );
}

function resolveFieldLine(
  product: CatalogProduct,
  englishPrefix: string,
  chinesePrefix: RegExp,
) {
  for (const field of product.previewFields) {
    const translatedCandidate =
      field.translated ?? translateCatalogLine(field.original) ?? null;
    const safeTranslated = translatedCandidate ? toPdfSafeText(translatedCandidate) : null;

    if (safeTranslated?.startsWith(`${englishPrefix}:`)) {
      return safeTranslated;
    }

    if (chinesePrefix.test(field.original)) {
      return safeTranslated ?? toPdfSafeText(field.original);
    }
  }

  return null;
}

function buildProductPanel(
  product: CatalogProduct,
  page: Awaited<ReturnType<PDFDocument["getPages"]>>[number],
) {
  const leftX = Math.max(18, product.anchor.x - 4);
  const priceX = clamp(
    product.priceLabelLine?.x ?? product.anchor.x + 142,
    leftX + 112,
    page.getWidth() - 122,
  );
  const top = Math.max(12, product.anchor.top - 4);
  const rowHeight = 17;
  const visibleRows = 7;

  return {
    leftX,
    priceX,
    top,
    width: Math.min(page.getWidth() - leftX - 8, priceX - leftX + 96),
    height: rowHeight * visibleRows + 12,
  } satisfies ProductPanel;
}

function drawProductPanel(
  page: Awaited<ReturnType<PDFDocument["getPages"]>>[number],
  product: CatalogProduct,
  pageHeight: number,
  font: Awaited<ReturnType<PDFDocument["embedFont"]>>,
  boldFont: Awaited<ReturnType<PDFDocument["embedFont"]>>,
) {
  const priceText = toPdfSafeText(product.priceMatch.displayPrice ?? "");

  if (!priceText) {
    return buildProductPanel(product, page);
  }

  const panel = buildProductPanel(product, page);
  const defaultSize = 11;
  const leftMaxWidth = Math.max(72, panel.priceX - panel.leftX - 14);
  const priceLabelText = "Preço:";
  const stockLabelText = "Estoque:";
  const modelLine =
    resolveFieldLine(product, "Modelo", /^型号/u) ??
    toPdfSafeText(`Modelo: ${product.sku}`);
  const productLine = resolveFieldLine(product, "Produto", /^品名/u);
  const materialLine = resolveFieldLine(product, "Material", /^材质/u);
  const weightLine = resolveFieldLine(product, "Peso", /^克重/u);
  const dimensionsLine =
    resolveFieldLine(product, "Dimensões da embalagem", /^包装/u) ??
    resolveFieldLine(product, "Dimensões", /^尺/u);
  const volumeLine = resolveFieldLine(product, "Volume", /^体积/u);
  const caseLine = resolveFieldLine(product, "Caixa master", /^装箱数/u);
  const rows = [
    { left: modelLine, rightLabel: priceLabelText, rightValue: priceText },
    { left: productLine },
    { left: materialLine, rightLabel: stockLabelText },
    { left: weightLine },
    { left: dimensionsLine },
    { left: volumeLine },
    { left: caseLine },
  ].filter((row) => row.left || row.rightLabel || row.rightValue);

  const rowHeight = 17;
  const panelHeight = rowHeight * rows.length + 12;

  page.drawRectangle({
    x: panel.leftX - 4,
    y: pageHeight - panel.top - panelHeight - 3,
    width: panel.width,
    height: panelHeight,
    color: rgb(0.95, 0.95, 0.95),
    opacity: 1,
  });

  rows.forEach((row, index) => {
    const rowTop = panel.top + 3 + index * rowHeight;

    if (row.left) {
      drawLineText(
        page,
        pageHeight,
        font,
        row.left,
        panel.leftX,
        rowTop,
        defaultSize,
        leftMaxWidth,
        rgb(0.18, 0.2, 0.26),
      );
    }

    if (row.rightLabel) {
      const labelFitted = drawLineText(
        page,
        pageHeight,
        font,
        row.rightLabel,
        panel.priceX,
        rowTop,
        defaultSize,
        48,
        rgb(0.18, 0.2, 0.26),
      );

      if (row.rightValue && labelFitted) {
        drawLineText(
          page,
          pageHeight,
          boldFont,
          row.rightValue,
          panel.priceX + labelFitted.width + 8,
          rowTop,
          defaultSize,
          70,
          rgb(0.79, 0.18, 0.18),
        );
      }
    }
  });

  return {
    ...panel,
    height: panelHeight,
  } satisfies ProductPanel;
}

function drawTranslatedLine(
  page: Awaited<ReturnType<PDFDocument["getPages"]>>[number],
  line: PageLine,
  translated: string,
  pageHeight: number,
  font: Awaited<ReturnType<PDFDocument["embedFont"]>>,
) {
  const safeText = toPdfSafeText(translated);

  if (!safeText) {
    return;
  }

  const fitted = fitText(font, safeText, clamp(line.height * 0.88, 8, 15), line.width + 40);

  if (!fitted) {
    return;
  }

  page.drawRectangle({
    x: line.x - 4,
    y: pageHeight - line.top - line.height - 6,
    width: Math.max(line.width + 10, fitted.width + 12),
    height: Math.max(line.height + 12, fitted.size + 10),
    color: rgb(0.95, 0.95, 0.95),
    opacity: 1,
  });
  page.drawText(fitted.text, {
    x: line.x,
    y: pageHeight - line.top - fitted.size - 1,
    size: fitted.size,
    font,
    color: rgb(0.18, 0.2, 0.26),
  });
}

export async function generateOutputPdf(
  sourceBytes: Uint8Array,
  pagesWithLines: Array<{ height: number; lines: PageLine[] }>,
  products: CatalogProduct[],
  options: PdfGenerationOptions,
) {
  const pdfDocument = await PDFDocument.load(sourceBytes.slice());
  const regularFont = await pdfDocument.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDocument.embedFont(StandardFonts.HelveticaBold);
  const pages = pdfDocument.getPages();

  pages.forEach((page, pageIndex) => {
    const pageMetadata = pagesWithLines[pageIndex];
    const pageHeight = pageMetadata?.height ?? page.getHeight();
    const pageProducts = products.filter((item) => item.page === pageIndex + 1);
    const productPanels = pageProducts.map((product) =>
      drawProductPanel(page, product, pageHeight, regularFont, boldFont),
    );

    if (options.translatePdf && pageMetadata) {
      for (const line of pageMetadata.lines) {
        if (productPanels.some((panel) => lineIntersectsPanel(line, panel))) {
          continue;
        }

        const translated = translateCatalogLine(line.text);

        if (!translated || translated === line.text) {
          continue;
        }

        drawTranslatedLine(page, line, translated, pageHeight, regularFont);
      }
    }
  });

  return pdfDocument.save();
}
