import {
  PDFDocument,
  StandardFonts,
  degrees,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  scale as scaleGraphics,
  type PDFFont,
} from "pdf-lib";

import type { PDFDocumentProxy } from "pdfjs-dist";
import { sampleItemColors } from "@/features/pdf-viewer/pdf-item-colors";
import type { InspectedTextItem, PdfRgbColor } from "@/features/pdf-viewer/pdf-inspector.types";
import { createEditedPdfFilename } from "./download-pdf-copy";
import { savePdfOutput } from "./save-pdf-output";

export type PdfTextEdit = {
  pageNumber: number;
  text: string;
  original: InspectedTextItem;
  scale: number;
};

type FontVariant = {
  regular: StandardFonts;
  bold: StandardFonts;
  italic: StandardFonts;
  boldItalic: StandardFonts;
};

type FittedText = {
  fontSize: number;
  horizontalScale: number;
};

const FONT_VARIANTS: Record<"helvetica" | "times" | "courier", FontVariant> = {
  helvetica: {
    regular: StandardFonts.Helvetica,
    bold: StandardFonts.HelveticaBold,
    italic: StandardFonts.HelveticaOblique,
    boldItalic: StandardFonts.HelveticaBoldOblique,
  },
  times: {
    regular: StandardFonts.TimesRoman,
    bold: StandardFonts.TimesRomanBold,
    italic: StandardFonts.TimesRomanItalic,
    boldItalic: StandardFonts.TimesRomanBoldItalic,
  },
  courier: {
    regular: StandardFonts.Courier,
    bold: StandardFonts.CourierBold,
    italic: StandardFonts.CourierOblique,
    boldItalic: StandardFonts.CourierBoldOblique,
  },
};

const BLACK: PdfRgbColor = { red: 0, green: 0, blue: 0 };
const WHITE: PdfRgbColor = { red: 1, green: 1, blue: 1 };
const MIN_HORIZONTAL_SCALE = 0.72;
const MAX_HORIZONTAL_SCALE = 1.2;

function resolveFontGroup(original: InspectedTextItem): keyof typeof FONT_VARIANTS {
  const descriptor = `${original.fontName ?? ""} ${original.fontFamily ?? ""}`.toLowerCase();
  if (/times|serif|georgia|garamond|cambria/.test(descriptor)) return "times";
  if (/courier|mono|consolas|menlo/.test(descriptor)) return "courier";
  return "helvetica";
}

function resolveStandardFont(original: InspectedTextItem): StandardFonts {
  const variants = FONT_VARIANTS[resolveFontGroup(original)];
  const isBold = original.fontWeight === "bold" || /bold|black|heavy|semibold|demi/.test(original.fontName ?? "");
  const isItalic = original.fontStyle === "italic" || /italic|oblique|slanted/.test(original.fontName ?? "");

  if (isBold && isItalic) return variants.boldItalic;
  if (isBold) return variants.bold;
  if (isItalic) return variants.italic;
  return variants.regular;
}

function fitTextToWidth(
  font: PDFFont,
  text: string,
  preferredSize: number,
  availableWidth: number,
  angle: number,
): FittedText {
  if (!text || availableWidth <= 0) {
    return { fontSize: preferredSize, horizontalScale: 1 };
  }

  const measuredWidth = Math.max(0.01, font.widthOfTextAtSize(text, preferredSize));
  const desiredScale = availableWidth / measuredWidth;

  if (Math.abs(angle) < 0.1 && desiredScale >= MIN_HORIZONTAL_SCALE) {
    return {
      fontSize: preferredSize,
      horizontalScale: Math.min(MAX_HORIZONTAL_SCALE, Math.max(MIN_HORIZONTAL_SCALE, desiredScale)),
    };
  }

  if (measuredWidth <= availableWidth) {
    return { fontSize: preferredSize, horizontalScale: 1 };
  }

  return {
    fontSize: Math.max(1, preferredSize * (availableWidth / measuredWidth)),
    horizontalScale: 1,
  };
}

function safeColor(color: PdfRgbColor | undefined, fallback: PdfRgbColor): PdfRgbColor {
  if (!color || ![color.red, color.green, color.blue].every(Number.isFinite)) return fallback;
  return {
    red: Math.min(1, Math.max(0, color.red)),
    green: Math.min(1, Math.max(0, color.green)),
    blue: Math.min(1, Math.max(0, color.blue)),
  };
}

/** Re-render original edited pages before sampling; session colours may be stale. */
async function recoverColors(source: PDFDocumentProxy, edits: PdfTextEdit[]) {
  const result = new Map<PdfTextEdit, ReturnType<typeof sampleItemColors>>();
  const groups = new Map<number, PdfTextEdit[]>();
  for (const edit of edits) {
    const group = groups.get(edit.pageNumber) ?? [];
    group.push(edit);
    groups.set(edit.pageNumber, group);
  }

  const canvas = globalThis.document.createElement("canvas");
  try {
    for (const [pageNumber, group] of groups) {
      const page = await source.getPage(pageNumber);
      const base = page.getViewport({ scale: 1 });
      // One canvas only, with an upper pixel budget for unusually large pages.
      const renderScale = Math.min(2, Math.sqrt(12_000_000 / (base.width * base.height)));
      const viewport = page.getViewport({ scale: renderScale });
      canvas.width = Math.max(1, Math.ceil(viewport.width));
      canvas.height = Math.max(1, Math.ceil(viewport.height));
      const context = canvas.getContext("2d", { alpha: false, willReadFrequently: true });
      if (!context) throw new Error("Não foi possível verificar o fundo do PDF.");
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: context, viewport, background: "#ffffff" }).promise;
      for (const edit of group) {
        const ratio = renderScale / (edit.scale > 0 ? edit.scale : 1);
        result.set(edit, sampleItemColors(canvas, {
          left: edit.original.left * ratio,
          top: edit.original.top * ratio,
          width: edit.original.width * ratio,
          height: edit.original.height * ratio,
        }, viewport.width, viewport.height));
      }
    }
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
  return result;
}

export async function exportEditedPdf(file: File, edits: PdfTextEdit[], source: PDFDocumentProxy): Promise<void> {
  const sourceBytes = await file.arrayBuffer();
  const pdfDocument = await PDFDocument.load(sourceBytes, { ignoreEncryption: false });
  const recoveredColors = await recoverColors(source, edits);
  const embeddedFonts = new Map<StandardFonts, PDFFont>();

  async function getFont(fontName: StandardFonts): Promise<PDFFont> {
    const cached = embeddedFonts.get(fontName);
    if (cached) return cached;
    const embedded = await pdfDocument.embedFont(fontName);
    embeddedFonts.set(fontName, embedded);
    return embedded;
  }

  for (const edit of edits) {
    const page = pdfDocument.getPage(edit.pageNumber - 1);
    if (!page) continue;

    const safeScale = edit.scale > 0 ? edit.scale : 1;
    const x = edit.original.left / safeScale;
    const preferredFontSize = Math.max(1, edit.original.fontSize / safeScale);
    const width = Math.max(preferredFontSize, edit.original.width / safeScale);
    const height = Math.max(preferredFontSize, edit.original.height / safeScale);
    const y = page.getHeight() - edit.original.top / safeScale - height;
    const sampled = recoveredColors.get(edit);
    const backgroundColor = safeColor(sampled?.backgroundColor, WHITE);

    page.drawRectangle({
      x,
      y,
      width,
      height: height * 1.15,
      color: rgb(backgroundColor.red, backgroundColor.green, backgroundColor.blue),
      borderWidth: 0,
    });

    // For a deletion, paint only the sampled paper colour; never draw empty text.
    if (edit.text.length === 0) continue;
    const font = await getFont(resolveStandardFont(edit.original));
    const fitted = fitTextToWidth(font, edit.text, preferredFontSize, width, edit.original.angle);
    const textColor = safeColor(sampled?.textColor, BLACK);
    const baselineY = y + Math.max(0, (height - fitted.fontSize) / 2);

    if (fitted.horizontalScale !== 1) {
      page.pushOperators(pushGraphicsState(), scaleGraphics(fitted.horizontalScale, 1));
    }

    page.drawText(edit.text, {
      x: fitted.horizontalScale === 1 ? x : x / fitted.horizontalScale,
      y: baselineY,
      size: fitted.fontSize,
      font,
      color: rgb(textColor.red, textColor.green, textColor.blue),
      rotate: degrees(-edit.original.angle),
      maxWidth: Math.max(width / fitted.horizontalScale, fitted.fontSize),
      lineHeight: fitted.fontSize * 1.05,
    });

    if (fitted.horizontalScale !== 1) {
      page.pushOperators(popGraphicsState());
    }
  }

  const outputBytes = new Uint8Array(await pdfDocument.save());
  await savePdfOutput(outputBytes, createEditedPdfFilename(file.name));
}
